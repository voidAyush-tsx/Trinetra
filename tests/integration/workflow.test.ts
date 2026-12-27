import { randomUUID } from "node:crypto";
import { expect,it,vi } from "vitest";
import "./learner-fixture";
import { schoolFixture } from "../../src/server/fixtures";
import { query,transaction } from "../../src/server/db";
import { fixtureClock } from "../../src/server/clock";
import { activeLease } from "../../src/server/lease";
import { claim,resumeReview,runOne } from "../../src/workflow/tasks";
import { checkpoint } from "../../src/workflow/checkpoint";

const a=schoolFixture("A");
const keys=[a.schoolId,a.caseId];
async function enqueue() {
  return (await query(`INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'workflow',$3)
    RETURNING task_key`,[...keys,a.reportedAt])).rows[0].task_key;
}
async function status() {
  return (await query(`SELECT state,version, (SELECT count(*)::int FROM operations WHERE school_id=$1 AND case_id=$2) ops,
    (SELECT count(*)::int FROM enrolments WHERE school_id=$1) grants FROM cases WHERE school_id=$1 AND id=$2`,keys)).rows[0];
}

it("pauses without a grant, rejects fake resume and rechecks a stored approval on the same thread",async()=>{
  const thread=await enqueue();
  await query("UPDATE courses SET requires_review=true WHERE school_id=$1 AND id=$2",[a.schoolId,a.courseId]);
  expect(await runOne()).toBe(true);
  expect(await status()).toMatchObject({state:"awaiting_approval",ops:0,grants:0});
  const config={configurable:{thread_id:thread}};
  const pending=await (await checkpoint()).getTuple(config);
  expect(pending?.pendingWrites?.some(w=>w[1]==="__interrupt__")).toBe(true);
  const approval=(await query(`SELECT a.id FROM approvals a JOIN proposals p ON p.school_id=a.school_id AND p.id=a.proposal_id
    WHERE p.school_id=$1 AND p.case_id=$2`,keys)).rows;
  expect(approval).toHaveLength(1);
  await expect(resumeReview(a.caseId,randomUUID())).rejects.toThrow();
  await expect(resumeReview(a.caseId,approval[0].id)).rejects.toThrow();
  expect(await runOne()).toBe(false);
  await query("UPDATE approvals SET status='approved',decided_by=$3,decided_at=$4 WHERE school_id=$1 AND id=$2",
    [a.schoolId,approval[0].id,a.managerId,a.reportedAt]);
  await resumeReview(a.caseId,approval[0].id);
  await runOne();
  expect(await status()).toMatchObject({state:"verifying",ops:1,grants:1});
  await runOne();
  await runOne();
  expect(await status()).toMatchObject({state:"closed",ops:1,grants:1});
  const end=await (await checkpoint()).getTuple(config);
  expect(end?.checkpoint.channel_values).toMatchObject({status:"closed",caseId:a.caseId,operationId:expect.any(String)});
  expect(JSON.stringify(end)).not.toMatch(/I paid|pay-88|sessionId|token_hash/);
},20000);

it("yields until the absolute payment deadlines",async()=>{
  await enqueue();
  const clock=vi.spyOn(fixtureClock,"now").mockReturnValue(a.reportedAt);
  await query("UPDATE payments SET status='authorized',captured=false,captured_at=NULL WHERE school_id=$1 AND id=$2",
    [a.schoolId,a.primary.paymentId]);
  await runOne();
  for (const seconds of [30,120]) {
    expect((await status()).state).toBe("waiting_payment");
    expect(await runOne()).toBe(false);
    clock.mockReturnValue(new Date(+a.reportedAt+seconds*1000));
    expect(await runOne()).toBe(true);
  }
  expect(await status()).toMatchObject({state:"handoff",ops:0});
},20000);

it("reclaims expired leases and rejects a stale commit",async()=>{
  await enqueue();
  const leases=await Promise.all([claim(),claim()]);
  const old=leases.find(Boolean)!;
  expect(leases.filter(Boolean)).toHaveLength(1);
  await query("UPDATE tasks SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE school_id=$1 AND id=$2",[a.schoolId,old.id]);
  const current=await claim();
  expect(current?.token).not.toBe(old.token);
  await expect(activeLease.run(old,()=>transaction(client=>client.query(
    "UPDATE cases SET reason='stale' WHERE school_id=$1 AND id=$2",keys)))).rejects.toThrow("lease lost");
  expect((await query("SELECT reason FROM cases WHERE school_id=$1 AND id=$2",keys)).rows[0].reason).not.toBe("stale");
});
