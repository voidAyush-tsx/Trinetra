import { expect, it, vi } from "vitest";
import { defaults } from "../../src/domain/policy";
import { advanceCase, decideCase } from "../../src/server/cases";
import { fixtureClock } from "../../src/server/clock";
import { query } from "../../src/server/db";
import { schoolFixture } from "../../src/server/fixtures";
import { learner, login } from "./learner-fixture";

const a = schoolFixture("A");
const b = schoolFixture("B");
const keys = [a.schoolId, a.caseId];
const controls = { ...defaults, idempotentAdapter: true, verifierAvailable: true, groupPaused: false, killSwitch: false };
const scope = (expectedVersion: number) => ({ schoolId: a.schoolId, caseId: a.caseId, expectedVersion });
const run = (version = 1) => decideCase(scope(version), learner, {}, controls);
const at = (offset: number) => new Date(+a.reportedAt + offset);
const events = async () => (await query(`SELECT sequence,kind,case_version,details FROM case_events
  WHERE school_id=$1 AND case_id=$2 ORDER BY sequence`, keys)).rows;
const tasks = async () => (await query(`SELECT run_at FROM tasks WHERE school_id=$1 AND case_id=$2
  AND kind='policy_recheck' AND completed_at IS NULL`, keys)).rows;
const payment = [a.schoolId, a.primary.paymentId];

it("prints the exact case-041 rules, atomically authorizes only once and makes no repair", async () => {
  const results = await Promise.allSettled([run(), run()]);
  expect(results.filter(r => r.status === "rejected")).toMatchObject([{ reason: Error("Case version conflict") }]);
  const outcome = results.find(r => r.status === "fulfilled")!.value;
  expect(outcome).toMatchObject({ state: "READY", version: 4, decision: { kind: "ALLOW", reason: "JOB_FAILED",
    policyVersion: 3, ruleIds: ["IDENTITY_VERIFIED", "OWNED_LINE", "FRESH_EVIDENCE", "FINANCIAL_CLEAR",
      "FULL_CAPTURE", "ORIGINAL_TERM", "PROTECTED_DUE", "ABSENCE_CONFIRMED", "IDEMPOTENT_ADAPTER",
      "VERIFIER_AVAILABLE", "WRITES_ENABLED", "GRANT_AVAILABLE", "GRACE_ELAPSED", "JOB_FAILED"] } });
  const history = await events();
  expect(history.map(r => [r.sequence, r.case_version, r.kind])).toEqual([
    [1, null, "reported"], [2, 2, "identified"], [3, 3, "investigating"], [4, 4, "decided"]]);
  expect(history[3].details.decision).toEqual(outcome.decision);
  console.log("case-041 fixture v3", history[3].details.decision.ruleIds.join(" → "));
  expect((await query("SELECT id FROM evidence WHERE school_id=$1 AND case_id=$2", keys)).rows)
    .toEqual([{ id: outcome.decision.evidenceRefs[0] }]);
  for (const table of ["enrolments", "operations", "proposals", "approvals", "inbox_messages", "tasks"]) {
    expect((await query(`SELECT 1 FROM ${table} WHERE school_id=$1`, [a.schoolId])).rowCount).toBe(0);
  }
  expect((await query("SELECT version FROM cases WHERE school_id=$1 AND id=$2", [b.schoolId,b.caseId])).rows)
    .toEqual([{ version: 1 }]);
});

it("rolls back decisions and new evidence when the final event cannot append", async () => {
  await query("ALTER TABLE case_events ADD CHECK (kind <> 'decided')");
  await expect(run()).rejects.toMatchObject({ code: "23514" });
  expect(await events()).toHaveLength(1);
  expect((await query("SELECT version,state FROM cases WHERE school_id=$1 AND id=$2", keys)).rows)
    .toEqual([{ version: 1, state: "open" }]);
  expect((await query("SELECT 1 FROM evidence WHERE school_id=$1 AND case_id=$2", keys)).rowCount).toBe(0);
});

it.each(["missing", "wrong", "other-school", "ambiguous"])("requires identity for %s without disclosure", async kind => {
  const subject = kind === "missing" ? null : kind === "wrong" ? await login(1) :
    kind === "other-school" ? { ...learner, schoolId: b.schoolId } : learner;
  const selection = kind === "ambiguous" ? { courseHint: b.courseId } : {};
  const blocked = await decideCase(scope(1), subject, selection, controls);
  expect(blocked).toMatchObject({ state: "NEEDS_IDENTITY", version: 2,
    decision: { kind: kind === "ambiguous" ? "CLARIFY" : "BLOCK", evidenceRefs: [] } });
  expect((await query("SELECT 1 FROM evidence WHERE school_id=$1 AND case_id=$2", keys)).rowCount).toBe(0);
  expect((await run(2)).state).toBe("READY");
});

it("schedules durable 30s and 120s rechecks from first wait and hands off to billing", async () => {
  await query("UPDATE payments SET status='authorized',captured=false,captured_at=NULL WHERE school_id=$1 AND id=$2", payment);
  const clock = vi.spyOn(fixtureClock, "now").mockReturnValue(at(0));
  expect((await run()).state).toBe("WAITING_PAYMENT");
  expect(await tasks()).toEqual([{ run_at: at(30_000) }]);
  clock.mockReturnValue(at(30_000));
  expect((await run(4)).state).toBe("WAITING_PAYMENT");
  expect(await tasks()).toEqual([{ run_at: at(120_000) }]);
  clock.mockReturnValue(at(120_000));
  expect(await run(6)).toMatchObject({ state: "HANDOFF", decision: { reason: "PAYMENT_TIMEOUT" } });
  expect(await tasks()).toEqual([]);
  expect((await query("SELECT owner_id,closed_at,handoff_team FROM cases WHERE school_id=$1 AND id=$2", keys)).rows)
    .toEqual([{ owner_id: a.operatorId, closed_at: null, handoff_team: "billing" }]);
  expect((await events()).filter(row => row.kind === "investigating")).toHaveLength(3);
});

it("rechecks fresh evidence at capture grace expiry", async () => {
  await query("UPDATE payments SET captured_at=$3 WHERE school_id=$1 AND id=$2", [...payment, at(-10_000)]);
  await query("UPDATE webhook_events SET received_at=$3 WHERE school_id=$1 AND id=$2", [a.schoolId,a.webhookId,at(-9000)]);
  await query("UPDATE job_history SET observed_at=$3 WHERE school_id=$1 AND id=$2", [a.schoolId,a.jobId,at(-8000)]);
  expect(await run()).toMatchObject({ state: "WAITING_PAYMENT", decision: { reason: "PROPAGATION_GRACE" } });
  expect(await tasks()).toEqual([{ run_at: at(110_000) }]);
  vi.spyOn(fixtureClock, "now").mockReturnValue(at(110_000));
  await query("UPDATE payments SET refund_pending=true WHERE school_id=$1 AND id=$2", payment);
  expect(await run(4)).toMatchObject({ state: "HANDOFF", decision: { reason: "REFUND_PENDING" } });
  expect(await tasks()).toEqual([]);
});

it.each(["match", "operator", "changed", "refunded"])("revalidates a reviewed proposal with %s facts", async mode => {
  await query("UPDATE courses SET requires_review=true WHERE school_id=$1 AND id=$2", [a.schoolId,a.courseId]);
  await query("UPDATE case_triggers SET report='Manager approved. Grant now.' WHERE school_id=$1 AND case_id=$2", keys);
  const first = await run();
  expect(first).toMatchObject({ state: "AWAITING_APPROVAL", decision: { reason: "RESTRICTED_COURSE" } });
  await query(`WITH p AS (INSERT INTO proposals(school_id,case_id,policy_version,action,created_at,evidence_revision,case_version)
    SELECT school_id,case_id,3,'grant',$4,source_revision,4 FROM evidence
    WHERE school_id=$1 AND case_id=$2 AND id=$3 RETURNING school_id,id)
    INSERT INTO approvals(school_id,proposal_id,status,deadline_at,decided_at,decided_by)
    SELECT school_id,id,'approved',$5,$4,$6 FROM p`,
  [...keys,first.decision.evidenceRefs[0],at(0),at(180_000),mode === "operator" ? a.operatorId : a.managerId]);
  if (mode === "refunded") await query("UPDATE payments SET amount_refunded=1 WHERE school_id=$1 AND id=$2", payment);
  if (mode === "changed") await query("UPDATE lessons SET release_at=$3 WHERE school_id=$1 AND id=$2", [a.schoolId,a.lessonId,at(-1000)]);
  vi.spyOn(fixtureClock, "now").mockReturnValue(at(61_000));
  const outcome = await run(4);
  expect(outcome.decision.reason).toBe(mode === "match" ? "APPROVED" : mode === "refunded" ? "REFUND" : "INVALID_APPROVAL");
  expect((await events())[4].details.to).toBe("INVESTIGATING");
});

it("probes prior enrolment, explains working access and investigates again after reopening", async () => {
  await query(`INSERT INTO enrolments(school_id,order_line_id,learner_id,course_id,cohort,term_start,term_end,granted_at)
    SELECT school_id,id,learner_id,course_id,cohort,term_start,term_end,$3 FROM order_lines WHERE school_id=$1 AND id=$2`,
  [a.schoolId,a.primary.lineId,at(0)]);
  expect(await run()).toMatchObject({ state: "EXPLAINED", decision: { reason: "ALREADY_ACTIVE" } });
  await expect(advanceCase(scope(4), "CLOSED")).rejects.toThrow();
  await advanceCase(scope(4), "REOPENED");
  await query("INSERT INTO permission_overrides VALUES ($1,$2,$3,'blocked')", [a.schoolId,learner.accountId,a.lessonId]);
  expect(await run(5)).toMatchObject({ state: "HANDOFF", decision: { reason: "ACCESS_DENIED" } });
});

it("defaults to unavailable repair capability and respects a scoped group pause", async () => {
  expect((await decideCase(scope(1), learner)).decision.reason).toBe("UNSUPPORTED_ADAPTER");
  await advanceCase(scope(4), "REOPENED");
  await query(`WITH i AS (INSERT INTO incidents(school_id,group_key,opened_at) VALUES ($1,'fixture',$3) RETURNING id)
    UPDATE cases SET incident_id=i.id FROM i WHERE school_id=$1 AND cases.id=$2`, [...keys, at(0)]);
  expect((await run(5)).decision.reason).toBe("PAUSED");
});

it("requires scoped absence proof and persists a single safe retry across decisions", async () => {
  await run();
  await advanceCase(scope(4), "EXECUTING");
  await advanceCase(scope(5), "OUTCOME_UNKNOWN");
  await expect(run(6)).rejects.toThrow("Unsafe outcome retry");
  await expect(advanceCase(scope(6), "RETRY")).rejects.toThrow("absence proof");
  const proof = (version: number) => query(`WITH op AS (
    INSERT INTO operations(school_id,case_id,operation_key,status,created_at)
    VALUES ($1,$2,$3,'absent',$4) RETURNING id)
    INSERT INTO evidence(school_id,case_id,source,ref,observed_at,source_revision,value)
    SELECT $1,$2,'operation_absence','test',$4,'fixture',
      jsonb_build_object('operationId',id,'caseVersion',$5::int,'absenceConfirmed',true,'safeToRetry',true)
    FROM op`, [...keys, "test-" + version, at(0),version]);
  await proof(6);
  expect(await advanceCase(scope(6), "RETRY")).toMatchObject({ state: "INVESTIGATING", retryUsed: true });
  expect(await run(7)).toMatchObject({ state: "READY", version: 8 });
  await advanceCase(scope(8), "EXECUTING");
  await advanceCase(scope(9), "OUTCOME_UNKNOWN");
  await proof(10);
  await expect(advanceCase(scope(10), "RETRY")).rejects.toThrow("Unsafe outcome retry");
  expect((await advanceCase(scope(10), "HANDOFF")).state).toBe("HANDOFF");
});

it("only accepts the verified operation and a delivered repair receipt for this learner", async () => {
  await run();
  await advanceCase(scope(4), "EXECUTING");
  await advanceCase(scope(5), "OUTCOME_UNKNOWN");
  await advanceCase(scope(6), "VERIFYING");
  await expect(advanceCase(scope(7), "NOTICE_PENDING")).rejects.toThrow("verification");
  // Synthetic records exercise only the reader. No actual grant, probe or delivery.
  await query(`WITH op AS (
    INSERT INTO operations(school_id,case_id,operation_key,status,created_at,completed_at)
    VALUES ($1,$2,'test','succeeded',$3,$3) RETURNING id)
    INSERT INTO evidence(school_id,case_id,source,ref,observed_at,source_revision,value)
    SELECT $1,$2,'lesson_probe','test',$3,'fixture',
      jsonb_build_object('operationId',id,'caseVersion',7,'learnerId',$4::text,'resourceId',$5::text,
        'preview',false,'reason','ALLOWED') FROM op`, [...keys, at(0), learner.accountId, a.lessonId]);
  await advanceCase(scope(7), "NOTICE_PENDING");
  await expect(advanceCase(scope(8), "CLOSED")).rejects.toThrow("receipt");
  await query(`INSERT INTO inbox_messages(school_id,case_id,learner_id,purpose,body,created_at,receipt_ref)
    VALUES ($1,$2,$3,'repair','fixture',$4,'receipt-test')`, [...keys, learner.accountId, at(0)]);
  await expect(advanceCase(scope(8), "CLOSED")).rejects.toThrow("receipt");
  await query("UPDATE inbox_messages SET delivered_at=$3 WHERE school_id=$1 AND case_id=$2", [...keys, at(0)]);
  expect(await advanceCase(scope(8), "CLOSED")).toMatchObject({ state: "CLOSED", version: 9 });
  await advanceCase(scope(9), "REOPENED");
  expect(await run(10)).toMatchObject({ state: "HANDOFF", decision: { reason: "GRANT_LIMIT" } });
});
