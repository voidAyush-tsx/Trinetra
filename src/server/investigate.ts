import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  attempt, candidate, correlatedFailures, collection, learnerSession, reference, request, result, snapshot,
  type Collection, type Investigation, type Line, type Reason,
} from "../domain/evidence";
import { defaults } from "../domain/policy";
import { readJobHistory } from "./adapters/jobs";
import { fetchPayment, listPaymentsForOrder, matchesAccount } from "./adapters/payments";
import { readRisk } from "./adapters/risk";
import { listOwnedOrderLines, readEnrolment, readLessonRules } from "./adapters/school";
import { checked, fingerprint, now, safeRef } from "./adapters/shared";
import { lessonOne } from "./lesson";
import type { Session } from "./sessions";

async function paymentEvidence(line: Line) {
  const payments = await listPaymentsForOrder(line);
  const candidates = payments.kind === "known" ? payments.value.items.filter(candidate) : [];
  return { payments, details: await Promise.all(candidates.map(fetchPayment)) };
}

export async function collect(line: Line, freshnessMs: number) {
  const [gateway, enrolment, risk, lesson, jobs] = await Promise.all([
    paymentEvidence(line), readEnrolment(line), readRisk(line), readLessonRules(line), readJobHistory(line),
  ]);
  const facts = collection.parse({ ...gateway, enrolment, risk, lesson, jobs });
  const time = now();
  if (facts.risk.kind === "known") {
    const age = Date.parse(time) - Date.parse(facts.risk.observedAt);
    if (age < 0 || age > freshnessMs) {
      facts.risk = { kind: "unknown", source: "risk", reason: "STALE", checkedAt: time };
    }
  }
  return facts;
}

// This describes the observed situation only. It never authorizes a write.
export function classify(line: Line, facts: Collection, time: string): Reason {
  const { payments, details, enrolment, lesson, risk, jobs } = facts;
  if (payments.kind === "unknown" || risk.kind === "unknown") return "MISSING_DATA";
  const items = payments.value.items;
  if (items.some(item => !matchesAccount(item, line))) return "ACCOUNT_MISMATCH";
  if (new Set(items.map(item => item.paymentRef)).size !== items.length ||
      new Set(items.map(item => item.id)).size !== items.length) return "MISSING_DATA";

  const captures = items.filter(candidate);
  if (details.length !== captures.length) return "MISSING_DATA";
  for (const [index, detail] of details.entries()) {
    if (detail.kind === "unknown") return "MISSING_DATA";
    if (!matchesAccount(detail.value, line)) return "ACCOUNT_MISMATCH";
    const summary = captures[index];
    if (attempt.keyof().options.some(key => summary[key] !== detail.value[key])) return "MISSING_DATA";
  }
  if (risk.value.cancelled || risk.value.flagged || captures.length > 1 ||
      line.currency !== "INR" || items.some(p => p.currency !== line.currency || p.amount !== line.amount)) {
    return "FINANCIAL_HOLD";
  }
  const detail = details[0];
  if (!detail) return "PAYMENT_PENDING";
  if (detail.kind !== "known") return "MISSING_DATA";
  const payment = detail.value;
  if (payment.refundPending===null || payment.disputed===null) return "MISSING_DATA";
  if (payment.amountRefunded > 0 || payment.refundPending || payment.disputed ||
      payment.status === "refunded") return "FINANCIAL_HOLD";
  if (payment.status !== "captured" || !payment.captured || !payment.capturedAt ||
      payment.capturedAt > time || payment.capturedAt < line.purchasedAt) return "MISSING_DATA";

  if (lesson.kind === "unknown" || enrolment.kind === "unknown" || jobs.kind === "unknown") return "MISSING_DATA";
  const rules = lesson.value;
  if (rules.blocked || !rules.published || rules.preview || rules.prerequisite ||
      line.end <= time || line.cohort !== "C") return "UNKNOWN_CAUSE";
  if (line.start > time || rules.releaseAt > time) return "RELEASE_LATER";
  if (enrolment.value === "active") return "ALREADY_ACTIVE";
  if (enrolment.value !== "absent") return "UNKNOWN_CAUSE";

  // Acknowledgement is transport evidence only. A later success, unrelated
  // payment or conflicting chronology makes a failure diagnosis uncertain.
  return jobs.value.length > 0 && correlatedFailures(facts, time) === jobs.value.length
    ? "JOB_FAILED" : "UNKNOWN_CAUSE";
}

function summarize(line: Line, facts: Collection, time: string) {
  const { payments, details, enrolment, lesson, jobs, risk } = facts;
  const observations = [payments, ...details, risk, enrolment, lesson, jobs];
  const lineRef = safeRef("line", line.lineRef);
  const sources = [
    reference.parse({ kind: "known", source: "orders", recordRef: lineRef }),
    ...observations.map(item => reference.parse(item.kind === "known"
      ? { kind: item.kind, source: item.source, recordRef: item.recordRef }
      : { kind: item.kind, source: item.source, reason: item.reason })),
  ];
  const attempts = payments.kind === "known" ? payments.value.items : [];
  const p = details.length === 1 && details[0].kind === "known" ? details[0].value : null;
  const rules = lesson.kind === "known" ? lesson.value : null;
  const value = snapshot.parse({
    reason: classify(line, facts, time), line: lineRef, sources,
    failedAttempts: attempts.filter(item => item.status === "failed").map(item => safeRef("pay", item.paymentRef)),
    captures: payments.kind === "known" ? attempts.filter(item => item.captured).length : null,
    rules: rules && { published: rules.published, preview: rules.preview, releaseAt: rules.releaseAt,
      blocked: rules.blocked, prerequisite: rules.prerequisite !== null },
    jobs: jobs.kind === "known" ? { total: jobs.value.length,
      correlatedFailures: correlatedFailures(facts, time),
      acknowledgement: jobs.value.length === 1 ? jobs.value[0].acknowledgement : null } : null,
    enrolment: enrolment.kind === "known" ? enrolment.value : null,
    risk: risk.kind === "known" ? risk.value : null,
    capture: p && { status: p.status, captured: p.captured, amount: p.amount, currency: p.currency,
      amountRefunded: p.amountRefunded, refundPending: p.refundPending, disputed: p.disputed },
  });
  // Hash validated facts, never the lookup times or the random evidence ID.
  const revision = fingerprint([line, value, observations.map(item =>
    item.kind === "known" ? item.sourceRevision : item.reason)]);
  return { value, revision };
}

const ownedCase = `FROM cases c
  JOIN accounts a ON a.school_id=c.school_id AND a.id=c.learner_id AND a.role='learner'
  JOIN sessions s ON s.school_id=c.school_id AND s.account_id=c.learner_id AND s.id=$4
  WHERE c.school_id=$1 AND c.id=$2 AND c.learner_id=$3
    AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()`;

const unavailable = () => ({ kind: "unavailable", reason: "MISSING_DATA" } as const);
const signIn = () => ({ kind: "sign_in" } as const);
const choiceFor = (line: Line) => fingerprint([line.schoolId, line.learnerId, line.lineId]);

// Server integration entry point. Session comes from resolveSession, never request JSON.
export async function readInvestigation(session: Session | null, input: z.input<typeof request>, freshnessMs: number, includeClosed = false) {
  const who = learnerSession.safeParse(session);
  const args = request.safeParse(input);
  if (!who.success || who.data.schoolId !== lessonOne.schoolId) return signIn();
  if (!args.success) return unavailable();
  const learner = who.data;
  const { caseId, courseHint, choice } = args.data;
  const scope = [learner.schoolId, caseId, learner.accountId, learner.sessionId];

  try {
    const owned = await checked(client => client.query(`SELECT c.trusted_order_line_id AS id ${ownedCase} AND ($5 OR c.closed_at IS NULL)`, [...scope,includeClosed]));
    if (owned.rowCount !== 1) return signIn();
    const trusted = z.strictObject({ id: z.uuid().nullable() }).parse(owned.rows[0]);
    const orders = await listOwnedOrderLines(learner, courseHint);
    if (orders.kind === "unknown") return unavailable();
    const eligible = orders.value.filter(l => !trusted.id || l.lineId === trusted.id);
    const selected = eligible.filter(l => !choice || choiceFor(l) === choice);
    if (selected.length !== 1) {
      return { kind: "select_order" as const, choices: eligible.map(l => ({
        choice: choiceFor(l), label: safeRef("order", l.orderRef),
      })) };
    }
    const line = selected[0];
    if (line.lineCount !== 1 || line.courseId !== lessonOne.courseId) return { kind: "unsupported" } as const;

    const facts = await collect(line, freshnessMs);
    const observedAt = now();
    const { value, revision } = summarize(line, facts, observedAt);
    return { kind: "collected" as const, line, facts, orderCheckedAt: orders.observedAt, observedAt, value, revision };
  } catch {
    return unavailable();
  }
}

export async function investigate(session: Session | null, input: z.input<typeof request>): Promise<Investigation> {
  const read = await readInvestigation(session, input, defaults.freshnessMs);
  if (read.kind === "unsupported") return unavailable();
  if (read.kind !== "collected") return result.parse(read);
  if (!session) return signIn();
  const { line, observedAt, value, revision } = read;
  const scope = [session.schoolId, input.caseId, session.accountId, session.sessionId];
  try {
    const evidenceId = randomUUID();
    const output = result.parse({ kind: "investigated", evidenceId, fingerprint: revision, observedAt, snapshot: value });
    // Revalidate scope and session at the only write, including any concurrent trusted match.
    const written = await checked(client => client.query(`
      INSERT INTO evidence(school_id,id,case_id,source,ref,observed_at,source_revision,value)
      SELECT c.school_id,$5,c.id,'investigation',$6,$7,$8,$9 ${ownedCase}
      AND c.state='open' AND (c.trusted_order_line_id IS NULL OR c.trusted_order_line_id=$10)
      AND EXISTS (SELECT 1 FROM order_lines l WHERE l.school_id=c.school_id AND l.learner_id=c.learner_id
                  AND l.id=$10 AND l.order_id=$11 AND l.course_id=$12)`,
    [...scope, evidenceId, value.line, observedAt, revision, value, line.lineId, line.orderId, line.courseId]));
    return written.rowCount === 1 ? output : unavailable();
  } catch {
    // Do not leak provider errors, request details or database diagnostics.
    return unavailable();
  }
}
