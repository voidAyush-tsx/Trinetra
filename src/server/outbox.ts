import "server-only";
import { evaluatePolicy } from "../domain/policy";
import { lifecycleChange, lock, save } from "./cases";
import { getClock } from "./clock";
import { getConfig } from "./config";
import { query, transaction } from "./db";
import { deliver, queueNotice } from "./inbox";
import { lessonOne } from "./lesson";
import { currentPolicy } from "./queries";
import { fixtureControls, lockSources, reread } from "./repair";
import { currentLesson, verifyWithAgent } from "./verify";

// Only committed repair tasks are consumed. Concurrent workers may both
// probe, but must acquire the case lock and reclaim the same due task.
export async function processRepairTask(beforeDelivery?: () => void, boundCase?: string) {
  const { schoolId } = lessonOne;
  const { rows: [task] } = await query(`SELECT t.id,t.case_id,t.kind,t.attempts,c.version FROM tasks t
    JOIN cases c ON c.school_id=t.school_id AND c.id=t.case_id
    WHERE t.school_id=$1 AND ($3::uuid IS NULL OR t.case_id=$3) AND t.completed_at IS NULL AND t.run_at<=$2 AND
    ((t.kind='verify_access' AND c.state='verifying') OR (t.kind='deliver_notice' AND c.state='notice_pending'))
    ORDER BY t.run_at,t.id LIMIT 1`, [schoolId,getClock().now(),boundCase]);
  if (!task) return false;
  const caseId = task.case_id;
  const scope = { schoolId,caseId,expectedVersion: task.version };
  const assessment = getConfig().PAYMENTS_MODE!=="fixture"?null:await verifyWithAgent(caseId,task.kind === "deliver_notice",task.attempts).catch(() => null);
  const result = assessment?.result;
  return transaction(async client => {
    const held = await client.query("SELECT version FROM cases WHERE school_id=$1 AND id=$2 FOR UPDATE", [schoolId,caseId]);
    if (held.rows[0]?.version !== task.version) return false;
    const row = await lock(client,scope);
    const { rows: [work] } = await client.query(`SELECT attempts,first_failure_at FROM tasks WHERE school_id=$1
      AND id=$2 AND completed_at IS NULL AND run_at<=$3 FOR UPDATE`, [schoolId,task.id,getClock().now()]);
    if (!work || work.attempts !== task.attempts) return false;
    if (assessment) await client.query(`INSERT INTO case_events(school_id,case_id,kind,occurred_at,details)
      VALUES ($1,$2,'agent_verification',$3,$4)`, [schoolId,caseId,getClock().now(),{ agents:assessment.agents }]);
    const notice = task.kind === "deliver_notice";
    const { existing,op,paused,restricted } = await lockSources(client,scope,row.lineId);
    const read = result && await reread(client,result.subject,caseId);
    const policy = await currentPolicy(client,schoolId);
    const at = getClock().now();
    const finish = () => client.query("UPDATE tasks SET completed_at=$3 WHERE school_id=$1 AND id=$2", [schoolId,task.id,at]);
    async function handoff(reason: string, team: "billing" | "support" | "course admin" = "support") {
      await save(client,scope,row,{ type: "HANDOFF", reason,team },at);
      await finish();
      return true;
    }
    async function retry(reason: string, delays: number[]) {
      const first = work.first_failure_at ?? at;
      const next = delays[work.attempts];
      if (!next) return handoff(reason,notice ? "support" : "course admin");
      await client.query(`UPDATE tasks SET attempts=attempts+1,first_failure_at=$3,run_at=$4
        WHERE school_id=$1 AND id=$2`, [schoolId,task.id,first,new Date(+first+next*1000)]);
      return true;
    }
    if (!result || !read || read.kind !== "collected" || getConfig().PAYMENTS_MODE !== "fixture")
      return handoff("MISSING_DATA","billing");
    const { probe } = result;
    const decision = evaluatePolicy({ ...lessonOne, now: +at, identity: "verified", learnerId: row.learnerId,
      policy, controls: fixtureControls, restricted, previousGrant: true, firstWaitAt: null, approval: null,
      probe: { ...probe, checkedAt: +probe.checkedAt }, evidence: { ...read,evidenceId: op?.id } });
    const detail = read.facts.details[0];
    if (decision.team === "billing" || decision.kind === "WAIT" || detail?.kind !== "known" ||
        detail.value.id !== op?.payment_id) return handoff(decision.reason,"billing");
    if (paused || !op || op.case_id !== caseId || op.status !== "succeeded" || op.enrolment_id !== existing?.id ||
        read.line.lineId !== row.lineId || read.revision !== result.read.revision)
      return handoff("EVIDENCE_CHANGED");
    if (decision.reason !== "ALREADY_ACTIVE" || !currentLesson(probe,at) || !existing.active) {
      const reason = probe.reason === "ALLOWED" ? decision.reason : probe.reason;
      return notice ? handoff(reason) : retry(reason,[5,20]);
    }
    if (assessment?.agents.review || !result.checks.currentPayment || !result.checks.exactEnrolment ||
        !result.checks.paidLesson || !result.checks.repair) return handoff("AGENT_REVIEW");
    const proofSource = notice ? "delivery_probe" : "lesson_probe";
    await client.query(`INSERT INTO evidence(school_id,case_id,source,ref,observed_at,source_revision,value)
        VALUES ($1,$2,$6,'lesson-1',$3,$4,$5)`, [schoolId,caseId,probe.checkedAt,read.revision,
        { operationId: op.id,caseVersion: row.version,learnerId: row.learnerId,resourceId: probe.resourceId,
          reason: probe.reason,preview: false },proofSource]);
    if (!notice) {
      const change = await lifecycleChange(client,scope,row,"NOTICE_PENDING",at);
      await save(client,scope,row,change,at);
      await queueNotice(client,scope,row.learnerId,at);
    } else {
      await client.query("SAVEPOINT sending");
      try {
        beforeDelivery?.();
        await deliver(client,scope,row.learnerId,at);
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT sending");
        return retry("NOTICE_FAILED",[10,60]);
      }
      const change = await lifecycleChange(client,scope,row,"CLOSED",at);
      await save(client,scope,row,change,at);
    }
    await finish();
    return true;
  });
}
