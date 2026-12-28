import "server-only";
import { verifier, type Proof } from "../agents/verifier";
import { caseRun } from "./agent-controller";
import {getConfig} from "./config";
import { getClock } from "./clock";
import { readInvestigation } from "./investigate";
import { currentPolicy } from "./queries";
import { defaults, evaluatePolicy } from "../domain/policy";
import { withFixtureReads } from "./adapters/shared";
import { transaction } from "./db";
import { lessonOne, probeLesson } from "./lesson";
import { fixtureControls, subjectFor } from "./repair";

// The verifier owns no command connection. Both reads require the same
// committed learner identity used by the actual protected lesson.
export async function verify(caseId: string, delivery = false) {
  if(getConfig().PAYMENTS_MODE!=="fixture") return null;
  const subject = await subjectFor(caseId);
  if (!subject) return null;
  return transaction(async client => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout='1500ms'");
    const read = await withFixtureReads(client, () =>
      readInvestigation(subject, { caseId }, defaults.freshnessMs, delivery));
    if (read.kind !== "collected") return null;
    const probe = await withFixtureReads(client, () => probeLesson(subject, lessonOne));
    const { rows: [record] } = await client.query(`SELECT o.id,o.payment_id,
      e.id IS NOT NULL AS exact, m.receipt_ref IS NOT NULL AND m.delivered_at <= $5
      AND m.delivered_at >= o.completed_at AND b.sent_at=m.delivered_at AS delivered
      FROM cases c LEFT JOIN operations o ON o.school_id=c.school_id AND o.case_id=c.id
        AND o.status='succeeded' AND o.completed_at <= $5 AND o.enrolment_id IS NOT NULL
      LEFT JOIN enrolments e ON e.school_id=c.school_id AND e.id=o.enrolment_id
        AND e.order_line_id=c.trusted_order_line_id AND e.learner_id=c.learner_id
        AND e.active AND e.term_start<=$5 AND $5<e.term_end
      LEFT JOIN inbox_messages m ON $6 AND m.school_id=c.school_id AND m.case_id=c.id
        AND m.learner_id=c.learner_id AND m.purpose='repair' AND length(trim(m.receipt_ref))>0
      LEFT JOIN outbox b ON b.school_id=c.school_id AND b.message_id=m.id
      WHERE c.school_id=$1 AND c.id=$2 AND c.learner_id=$3 AND c.trusted_order_line_id=$4`,
    [subject.schoolId,caseId,subject.accountId,read.line.lineId,getClock().now(),delivery]);
    const policy = await currentPolicy(client,subject.schoolId);
    const now = getClock().now();
    const decision = evaluatePolicy({ ...lessonOne, learnerId:subject.accountId, identity:"verified", now:+now,
      controls:fixtureControls, policy, restricted:false, previousGrant:true, approval:null, firstWaitAt:null,
      probe:{ ...probe, checkedAt:+probe.checkedAt }, evidence:{ ...read, evidenceId:record?.id ?? "observation" } });
    const detail = read.facts.details[0];
    const repair = !!record?.id;
    const checks = {
      currentPayment: decision.ruleIds.includes("FULL_CAPTURE") && detail?.kind === "known" &&
        (!repair || detail.value.id === record.payment_id),
      exactEnrolment: read.value.enrolment === "active" && (repair ? record.exact === true : !!record),
      paidLesson: decision.reason === "ALREADY_ACTIVE" && currentLesson(probe,now),
      repair, noticeReceipt: delivery && record?.delivered === true,
      explanation: decision.reason === "RELEASE_LATER" ? "RELEASE_INFO" as const :
        decision.reason === "ALREADY_ACTIVE" ? "SIGN_IN" as const : undefined,
    };
    return { subject, read, probe, checks };
  });
}

export function currentLesson(probe: Awaited<ReturnType<typeof probeLesson>>, now: Date) {
  const age = +now - +probe.checkedAt;
  return probe.reason === "ALLOWED" && probe.resourceId === lessonOne.lessonId &&
    age >= 0 && age <= defaults.freshnessMs;
}


// PLAN has no record selector. The controller binds every mandatory check
// to a single case and keeps the raw read outside the model boundary.
export async function verifyWithAgent(caseId: string, delivery: boolean, attempts: number) {
  const run = await caseRun(caseId);
  let result: Awaited<ReturnType<typeof verify>> = null;
  const summary = await verifier(run,delivery,async tools => {
    if (tools.includes("noticeReceipt") !== delivery) throw Error("Wrong verification phase");
    result = await verify(caseId,delivery);
    const proof: Proof = { currentPayment:false, exactEnrolment:false, paidLesson:false, repair:false,
      retryAvailable:attempts < 2, ...result?.checks };
    if (proof.repair) delete proof.explanation;
    return proof;
  });
  return { result: result as Awaited<ReturnType<typeof verify>>,
    agents: { ...summary, audit:run.audit, review:run.review } };
}
