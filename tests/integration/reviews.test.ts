import { randomUUID } from "node:crypto";
import { expect,it,vi } from "vitest";
import { learner,login } from "./learner-fixture";
import { fixtureClock } from "../../src/server/clock";
import { query } from "../../src/server/db";
import { schoolFixture } from "../../src/server/fixtures";
import { handoffReferences } from "../../src/server/inbox";
import { staffCase } from "../../src/server/ops";
import { decideCase } from "../../src/server/cases";
import { fixtureControls,repair } from "../../src/server/repair";
import { decideReview } from "../../src/server/reviews";
import { runOne } from "../../src/workflow/tasks";

const a=schoolFixture("A");
const keys=[a.schoolId,a.caseId];
const approve={action:"APPROVE",expectedVersion:4,reason:"Original term and ownership checked"};
const refund=()=>query("UPDATE payments SET amount_refunded=1 WHERE school_id=$1 AND id=$2",[a.schoolId,a.primary.paymentId]);
async function pause() {
  const manager=await login(3);
  await query("UPDATE courses SET requires_review=true WHERE school_id=$1 AND id=$2",[a.schoolId,a.courseId]);
  await query("INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'workflow',$3)",[...keys,a.reportedAt]);
  await runOne();
  const {rows:[p]}=await query(`SELECT p.* ,a.id AS approval FROM proposals p JOIN approvals a
    ON p.school_id=a.school_id AND p.id=a.proposal_id WHERE p.school_id=$1 AND p.case_id=$2`,keys);
  expect(p).toMatchObject({term_start:a.purchasedAt,term_end:a.termEnd,learner_id:a.primary.learnerId,
    order_line_id:a.primary.lineId,course_id:a.courseId,reason:"RESTRICTED_COURSE",policy_version:3});
  expect(+p.expires_at - +p.created_at).toBe(300000);
  return {manager,id:p.approval};
}
async function status(id:string) {
  return (await query(`SELECT a.status,a.consumed_at,c.state,c.handoff_team,c.reason,
    (SELECT count(*)::int FROM enrolments WHERE school_id=$1) grants,
    (SELECT count(*)::int FROM case_events WHERE school_id=$1 AND case_id=$2 AND kind='review_decision') audits
    FROM cases c JOIN proposals p ON p.school_id=c.school_id AND p.case_id=c.id JOIN approvals a
    ON a.school_id=p.school_id AND a.proposal_id=p.id WHERE c.school_id=$1 AND c.id=$2 AND a.id=$3`,[...keys,id])).rows[0];
}

it("serializes two managers, replays one result and consumes once",async()=>{
  const {manager,id}=await pause();
  const second={...manager,accountId:randomUUID(),sessionId:randomUUID()};
  await query("INSERT INTO accounts(school_id,id,ref,role) VALUES ($1,$2,'second','manager')",[a.schoolId,second.accountId]);
  await query(`INSERT INTO sessions(school_id,id,account_id,token_hash,created_at,expires_at)
    VALUES ($1,$2,$3,repeat('a',64),now(),now()+interval '1 hour')`,[a.schoolId,second.sessionId,second.accountId]);
  const managers=[manager,second];
  const results=await Promise.all(managers.map(s=>decideReview(s,id,"same",approve)));
  expect(results.map(r=>r.code).sort()).toEqual([200,409]);
  const winner=managers[results.findIndex(r=>r.code===200)];
  expect((await decideReview(winner,id,"same",{...approve,action:"DECLINE"})).code).toBe(409);
  await runOne();
  await runOne();
  await runOne();
  expect(await decideReview(winner,id,"same",approve)).toEqual({code:200,outcome:"approved"});
  expect(await status(id)).toMatchObject({state:"closed",grants:1,status:"approved",consumed_at:a.reportedAt,audits:1});
},20000);

it("rejects unauthorized and malformed reviews and persists a decline",async()=>{
  const {manager,id}=await pause();
  for(const account of [learner,await login(2)]) expect((await decideReview(account,id,"key",approve)).code).toBe(403);
  expect((await decideReview({...manager,schoolId:schoolFixture("B").schoolId},id,"key",approve)).code).toBe(404);
  for(const reason of [" ","x".repeat(501)]) expect((await decideReview(manager,id,"key",{...approve,reason})).code).toBe(422);
  expect((await decideReview(manager,id,"key",{...approve,expectedVersion:3})).code).toBe(409);
  const decline={...approve,action:"DECLINE"};
  expect((await decideReview(manager,id,"key",decline)).outcome).toBe("declined");
  expect((await decideReview(manager,id,"new",approve)).code).toBe(409);
  await runOne();
  expect(await status(id)).toMatchObject({state:"handoff",handoff_team:"support",grants:0,status:"declined",audits:1});
},20000);

it.each(["before","after"])("invalidates refunds %s acceptance",async when=>{
  const {manager,id}=await pause();
  if (when==="before") await refund();
  expect((await decideReview(manager,id,"refund",approve)).code).toBe(when==="before"?409:200);
  if (when==="after") await refund();
  await runOne();
  expect(await status(id)).toMatchObject({state:"handoff",handoff_team:"billing",reason:"REFUND",
    status:"stale",grants:0,consumed_at:null});
  expect(await handoffReferences(learner)).toEqual(["case-041"]);
  expect(await handoffReferences(await login(1))).toEqual([]);
  const summary=await staffCase(await login(2),a.caseId);
  expect(summary).toMatchObject({ref:"case-••41",orderRef:"order-••88",policy:3,operations:[],
    lastSafeMessage:"Your access request is still open.",evidenceTimes:expect.arrayContaining([a.reportedAt]),
    handoff:{queue:"billing",failedChecks:["REFUND"],nextAction:expect.stringContaining("refund")}});
  expect(JSON.stringify(summary)).not.toMatch(/pay-88|I paid|agents|prompt|learner-17/);
  expect(await staffCase(manager,schoolFixture("B").caseId)).toBeNull();
},20000);

it.each(["policy","deadline","wall","changed after approval"])("requires a separate decision on %s",async mode=>{
  const {manager,id}=await pause();
  if(mode==="policy") await query("INSERT INTO policies VALUES ($1,4,$2,1,true)",[a.schoolId,a.reportedAt]);
  if(mode==="deadline") vi.spyOn(fixtureClock,"now").mockReturnValue(new Date(+a.reportedAt+300000));
  if(mode==="wall") await query("UPDATE proposals SET wall_deadline=clock_timestamp() WHERE school_id=$1 AND case_id=$2",keys);
  if(mode!=="wall") expect((await decideReview(manager,id,"check",approve)).code).toBe(mode==="changed after approval"?200:409);
  if(mode==="changed after approval") await query("UPDATE courses SET requires_review=false WHERE school_id=$1 AND id=$2",[a.schoolId,a.courseId]);
  expect(await runOne()).toBe(true);
  expect(await status(id)).toMatchObject({state:"awaiting_approval",status:"stale",grants:0,consumed_at:null});
  expect((await query("SELECT 1 FROM proposals WHERE school_id=$1 AND case_id=$2",keys)).rowCount).toBe(2);
  expect((await decideReview(manager,id,"retry",approve)).code).toBe(409);
  expect(await runOne()).toBe(false);
},20000);

it.each(["refund","restriction"])("rechecks a %s change inside the READY command",async mode=>{
  const {manager,id}=await pause();
  expect((await decideReview(manager,id,"approve",approve)).code).toBe(200);
  const ready=await decideCase({schoolId:a.schoolId,caseId:a.caseId,expectedVersion:4},learner,{},fixtureControls);
  expect(ready.state).toBe("READY");
  const proposal=(await query("SELECT proposal_id FROM approvals WHERE school_id=$1 AND id=$2",[a.schoolId,id])).rows[0];
  if (mode==="refund") await refund();
  else await query("UPDATE courses SET requires_review=false WHERE school_id=$1 AND id=$2",[a.schoolId,a.courseId]);
  await repair({caseId:a.caseId,expectedVersion:ready.version,proposalRef:proposal.proposal_id});
  expect(await status(id)).toMatchObject({status:"stale",consumed_at:null,grants:0,
    state:mode==="refund"?"handoff":"awaiting_approval",reason:mode==="refund"?"REFUND":"INVALID_APPROVAL"});
},20000);
