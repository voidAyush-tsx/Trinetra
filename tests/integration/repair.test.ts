import { expect, it, vi } from "vitest";
import { decideCase } from "../../src/server/cases";
import { fixtureClock } from "../../src/server/clock";
import { closePool,query } from "../../src/server/db";
import { schoolFixture } from "../../src/server/fixtures";
import { inbox,success } from "../../src/server/inbox";
import { lessonOne, probeLesson } from "../../src/server/lesson";
import { processRepairTask } from "../../src/server/outbox";
import { fixtureControls,repair,TransportTimeout } from "../../src/server/repair";
import { currentLesson } from "../../src/server/verify";
import { learner,login } from "./learner-fixture";

const a = schoolFixture("A");
const keys = [a.schoolId,a.caseId];
const cmd = { caseId:a.caseId,expectedVersion:4 };
const at = (seconds:number) => new Date(+a.reportedAt + seconds*1000);
const deny = () => query("INSERT INTO permission_overrides VALUES ($1,$2,$3,'blocked')",
  [a.schoolId,a.primary.learnerId,a.lessonId]);
const refund = () => query("UPDATE payments SET amount_refunded=1 WHERE school_id=$1 AND id=$2",
  [a.schoolId,a.primary.paymentId]);
const fail = () => { throw Error("Unavailable"); };
async function ready() {
  const d = await decideCase({ ...cmd,schoolId:a.schoolId,expectedVersion:1 },learner,{},fixtureControls);
  expect(d.state).toBe("READY");
}
async function state() {
  return (await query(`SELECT state,reason,handoff_team,
    (SELECT count(*)::int FROM enrolments WHERE school_id=$1) AS grants,
    (SELECT count(*)::int FROM operations WHERE school_id=$1) AS operations,
    (SELECT count(*)::int FROM outbox WHERE school_id=$1) AS queued,
    (SELECT count(*)::int FROM inbox_messages WHERE school_id=$1 AND delivered_at IS NOT NULL) AS sent,
    (SELECT run_at FROM tasks WHERE school_id=$1 AND case_id=$2 AND completed_at IS NULL) AS due
    FROM cases WHERE school_id=$1 AND id=$2`,keys)).rows[0];
}

it("races commands, loses a committed response, restarts and delivers once",async () => {
  await ready();
  expect((await probeLesson(learner,lessonOne)).reason).toBe("NO_ENROLMENT");
  const lost = vi.fn(() => { throw new TransportTimeout(); });
  const [one,two] = await Promise.all([repair(cmd,lost),repair(cmd)]);
  expect(lost).toHaveBeenCalledOnce();
  expect(one).toEqual(two);
  expect(one.kind).toBe("committed");
  expect(await state()).toMatchObject({ state:"verifying", grants:1,operations:1,queued:0,sent:0 });
  const db = await query(`SELECT o.id,e.term_start,e.term_end FROM enrolments e JOIN operations o
    ON o.school_id=e.school_id AND o.enrolment_id=e.id WHERE o.school_id=$1 AND o.case_id=$2`,keys);
  expect(one).toMatchObject({ operationRef:db.rows[0].id });
  expect(db.rows[0]).toMatchObject({ term_start:a.purchasedAt,term_end:a.termEnd });
  await closePool();
  await processRepairTask();
  expect(await inbox(learner)).toEqual([]);
  await Promise.all([processRepairTask(),processRepairTask()]);
  expect(await state()).toMatchObject({ state:"closed",grants:1,operations:1,queued:1,sent:1,due:null });
  expect(await repair(cmd)).toEqual(one);
  const [message] = await inbox(learner);
  expect(message.body).toBe(success);
  expect(await inbox(await login(1))).toEqual([]);
  await inbox(learner,message.receipt);
  expect(await state()).toMatchObject({ state:"reopened",sent:1 });
});

it.each(["refund","deny","pause","existing"])("stops before writing on %s",async kind => {
  await ready();
  if (kind==="refund") await refund();
  if (kind==="deny") await deny();
  if (kind==="pause") await query("UPDATE schools SET repair_paused=true WHERE id=$1",[a.schoolId]);
  if (kind==="existing") await query(`INSERT INTO enrolments(school_id,order_line_id,learner_id,course_id,cohort,term_start,term_end,granted_at)
    SELECT school_id,id,learner_id,course_id,cohort,term_start,term_end,$3 FROM order_lines WHERE school_id=$1 AND id=$2`,
  [a.schoolId,a.primary.lineId,a.reportedAt]);
  const result = await repair(cmd);
  expect(result.kind).toBe(kind==="existing"?"pre_existing":kind==="pause"?"handoff":"reinvestigate");
  expect(await state()).toMatchObject({ operations:0,grants:kind==="existing"?1:0,queued:0,sent:0 });
});

it.each([false,true])("stops and alerts billing on refund, after proof %s",async after => {
  await ready();
  await repair(cmd);
  if (after) await processRepairTask();
  await refund();
  vi.spyOn(fixtureClock,"now").mockReturnValue(at(61));
  await processRepairTask();
  expect(await state()).toMatchObject({ state:"handoff",handoff_team:"billing",reason:"REFUND",grants:1,sent:0 });
});

it.each(["probe","notice"])("persists absolute %s retries and hands off",async kind => {
  await ready();
  await repair(cmd);
  if (kind==="probe") await deny();
  else await processRepairTask();
  const clock = vi.spyOn(fixtureClock,"now").mockReturnValue(at(0));
  for (const delay of kind==="probe"?[5,20]:[10,60]) {
    await processRepairTask(fail);
    expect(await inbox(learner)).toEqual([]);
    expect(await state()).toMatchObject({ state:kind==="probe"?"verifying":"notice_pending",due:at(delay),sent:0 });
    expect(await processRepairTask()).toBe(false);
    clock.mockReturnValue(at(delay));
  }
  await processRepairTask(fail);
  expect(await state()).toMatchObject({ state:"handoff",due:null,grants:1,operations:1,sent:0,
    reason:kind==="probe"?"DENIED":"NOTICE_FAILED" });
});

it("does not accept a generic HTTP 200 without the protected lesson",() => {
  const response = { status:200,resourceId:null,reason:"ALLOWED" as const,checkedAt:at(0) };
  expect(currentLesson(response,at(0))).toBe(false);
});

it("consumes exactly one scoped manager approval with the grant",async () => {
  await query("UPDATE courses SET requires_review=true WHERE school_id=$1 AND id=$2",[a.schoolId,a.courseId]);
  const decide = (expectedVersion:number) => decideCase({ ...cmd,schoolId:a.schoolId,expectedVersion },learner,{},fixtureControls);
  const first = await decide(1);
  expect(first.state).toBe("AWAITING_APPROVAL");
  const proposal = await query(`WITH p AS (
    INSERT INTO proposals(school_id,case_id,policy_version,action,created_at,evidence_revision,case_version)
    SELECT school_id,case_id,3,'grant',$4,source_revision,4 FROM evidence WHERE school_id=$1 AND case_id=$2 AND id=$3
    RETURNING school_id,id)
    INSERT INTO approvals(school_id,proposal_id,status,deadline_at,decided_at,decided_by)
    SELECT school_id,id,'approved',$5,$4,$6 FROM p RETURNING proposal_id`,
  [...keys,first.decision.evidenceRefs[0],at(0),at(90),a.managerId]);
  const approved = await decide(4);
  const request = { ...cmd,expectedVersion:approved.version,proposalRef:proposal.rows[0].proposal_id };
  const result = await repair(request);
  expect(result.kind).toBe("committed");
  expect(await repair(request)).toEqual(result);
  expect((await query("SELECT consumed_at FROM approvals WHERE school_id=$1 AND proposal_id=$2",
    [a.schoolId,request.proposalRef])).rows).toEqual([{ consumed_at:at(0) }]);
});

it("rechecks the lesson after verification before sending and never revokes",async () => {
  await ready();
  await repair(cmd);
  await processRepairTask();
  await deny();
  await processRepairTask();
  expect(await state()).toMatchObject({ state:"handoff",reason:"DENIED",grants:1,sent:0 });
});

it("retries just the notice after a transient failure",async () => {
  await ready();
  await repair(cmd);
  await processRepairTask();
  await processRepairTask(fail);
  vi.spyOn(fixtureClock,"now").mockReturnValue(at(10));
  await processRepairTask();
  expect(await state()).toMatchObject({ state:"closed",operations:1,grants:1,queued:1,sent:1 });
});

it.each([1,2])("reconciles a rolled back local statement timeout with at most one retry (%i faults)", async faults => {
  await ready();
  // Sequence increments survive transaction rollback in our disposable schema.
  await query(`CREATE SEQUENCE cancellations;
    CREATE FUNCTION cancel_queue() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF nextval('cancellations') <= ${faults} THEN
        RAISE EXCEPTION 'test timeout' USING ERRCODE='57014';
      END IF;
      RETURN NEW;
    END; $$;
    CREATE TRIGGER cancel_queue BEFORE INSERT ON tasks FOR EACH ROW EXECUTE FUNCTION cancel_queue()`);
  const result = await repair(cmd);
  expect(result.kind).toBe(faults===1?"committed":"handoff");
  expect((await query("SELECT last_value::int AS calls FROM cancellations")).rows[0].calls).toBe(2);
  expect(await state()).toMatchObject(faults===1 ? { state:"verifying",operations:1,grants:1 } :
    { state:"handoff",operations:0,grants:0 });
});

it.each(["deny","refund"])("suppresses stale confirmation after %s",async change=>{
  await ready();
  await repair(cmd);
  await processRepairTask();
  await processRepairTask();
  expect((await inbox(learner))[0].body).toBe(success);
  if (change==="deny") await deny();
  else await refund();
  const [message]=await inbox(learner);
  expect(message.link).toBeNull();
  expect(message.body).not.toContain("access is back");
  expect(await state()).toMatchObject({state:"closed",grants:1,operations:1,sent:1});
});
