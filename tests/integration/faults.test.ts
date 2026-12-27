import {test,expect,vi} from "vitest";
import {learner,login} from "./learner-fixture";
import {applyFault,presenter,runAccount,startRun} from "../../src/server/demo-faults";
import {query} from "../../src/server/db";
import {fixtureClock} from "../../src/server/clock";
import {submit} from "../../src/server/case-api";
import {resolveSession,rotateSession} from "../../src/server/sessions";
import {processMonitor} from "../../src/server/monitor";
import {runOne} from "../../src/workflow/tasks";

process.env.ENABLE_DEMO_CONTROLS="true";
process.env.ENABLE_DEMO_SIGN_IN="true";

test("hosted and production requests fail closed and only managers can start a scenario",async()=>{
  const headers=new Headers({host:"127.0.0.1:3000","x-forwarded-for":"127.0.0.1"});
  try {
    vi.stubEnv("NODE_ENV","production");
    expect(await presenter(headers)).toBe(false);
    vi.stubEnv("NODE_ENV","development");
    vi.stubEnv("VERCEL","1");
    expect(await presenter(headers)).toBe(false);
  } finally {vi.unstubAllEnvs();}
  expect(await startRun(learner,{scenario:"FAILED_JOB"})).toBeNull();
  expect(await startRun(await login(2),{scenario:"FAILED_JOB"})).toBeNull();
  expect(await startRun(await login(3),{scenario:"FAILED_JOB",sql:"anything"})).toBeNull();
});

test("group scenario isolates three reviews from previous runs",async()=>{
  const s=await login(3);
  await startRun(s,{scenario:"FAILED_JOB"});
  await startRun(s,{scenario:"THREE_FAILURES"});
  for(let i=0;i<3;i++) expect(await processMonitor(s.schoolId)).toBe(true);
  expect((await query("SELECT * FROM detections WHERE incident_id IS NOT NULL")).rowCount).toBe(3);
  expect((await query("SELECT * FROM operations")).rowCount).toBe(0);
});

test.each([
  ["FAILED_JOB","verifying"],["LOST_RESPONSE","verifying"],["BLOCK_LESSON","verifying"],
  ["INBOX_DOWN","verifying"],["PENDING","waiting_payment"],["PARTIAL_REFUND","handoff"],
  ["APPROVAL_EXPIRY","awaiting_approval"],["REFUND_WHILE_WAITING","awaiting_approval"],
  ["DUPLICATE","verifying"],
])("runs %s through the real workflow",async(scenario,expected)=>{
  const manager=await login(3);
  const run=(await startRun(manager,{scenario}))!;
  const account=await runAccount(run.id);
  const session=(await resolveSession((await rotateSession(undefined,account))!))!;
  const response=await submit(new Request("http://localhost",{method:"POST",headers:{"Idempotency-Key":"first"},
    body:JSON.stringify({message:"I paid for SQL Basics but my lesson is locked."})}),session);
  const {caseId}=await response.json();
  const state=async()=>(await query("SELECT state FROM cases WHERE school_id=$1 AND id=$2",[manager.schoolId,caseId])).rows[0].state;
  if(scenario==="DUPLICATE") {
    expect(await applyFault(session,run.id,{fault:"DUPLICATE"})).toBe(false);
    expect(await applyFault(manager,run.id,{fault:"DUPLICATE"})).toBe(true);
    expect((await query("SELECT * FROM monitor_tasks")).rowCount).toBe(1);
    await processMonitor(manager.schoolId);
  }
  await runOne();
  expect(await state()).toBe(expected);
  if(expected==="awaiting_approval") {
    const fault=scenario==="APPROVAL_EXPIRY"?"EXPIRE":"REFUND";
    expect(await applyFault(manager,run.id,{fault})).toBe(true);
    await runOne();
    expect(await state()).not.toBe("verifying");
  }
  if(expected==="verifying") {
    await runOne();
    const blocked=scenario==="BLOCK_LESSON";
    if(!blocked) await runOne();
    if(blocked || scenario==="INBOX_DOWN") {
      const start=+fixtureClock.now();
      const clock=vi.spyOn(fixtureClock,"now");
      for(const seconds of blocked?[5,20]:[10,60]) {
        clock.mockReturnValue(new Date(start+seconds*1000));
        expect(await runOne()).toBe(true);
      }
      expect(await state()).toBe("handoff");
    } else expect(await state()).toBe("closed");
  }
  expect((await query("SELECT * FROM operations")).rowCount).toBe(expected==="verifying"?1:0);
},20000);
