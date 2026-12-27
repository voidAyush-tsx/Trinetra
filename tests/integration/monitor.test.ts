import {fixtureClock} from "../../src/server/clock";
import {expect,test,vi} from "vitest";
import {learner,login} from "./learner-fixture";
import {query,transaction} from "../../src/server/db";
import {schoolFixture,seedRun} from "../../src/server/fixtures";
import {ingest,processMonitor,scan} from "../../src/server/monitor";
import {incident,lift} from "../../src/server/incidents";
import {inspect,submit} from "../../src/server/case-api";
import {requests} from "../../src/server/portal";
const a=schoolFixture("A"), b=schoolFixture("B"), school=a.schoolId;
async function tick(id=school) {
  await scan(id,true);
  for(let n=0;n<25 && await processMonitor(id);n++) { /* drain one page */ }
  expect((await query("SELECT attempts FROM monitor_tasks WHERE school_id=$1 AND done_at IS NULL",[id])).rows).toEqual([]);
}
test("one inbox task and a late paid signal cannot override a refund",async()=>{
  const event={schoolId:school,orderId:a.primary.orderId,mode:"fixture",eventId:"late-paid"};
  expect(await ingest(event)).toBe(true);
  expect(await ingest(event)).toBe(false);
  expect((await query("SELECT * FROM monitor_tasks WHERE school_id=$1",[school])).rowCount).toBe(1);
  await query("UPDATE payments SET amount_refunded=1 WHERE school_id=$1 AND order_id=$2",[school,event.orderId]);
  await processMonitor(school);
  expect((await query("SELECT * FROM detections WHERE school_id=$1",[school])).rowCount).toBe(0);
});
test("missing webhook and HTTP 200 are independent staff reviews until authenticated intake",async()=>{
  await tick();
  const rows=(await query("SELECT * FROM detections WHERE school_id=$1 ORDER BY acknowledgement",[school])).rows;
  expect(rows.map(r=>r.acknowledgement)).toEqual([200,null]);
  expect(await requests(learner,rows[0].case_id)).toEqual([]);
  expect((await inspect(learner,rows[0].case_id)).status).toBe(404);
  expect((await inspect(await login(2),rows[0].case_id)).status).toBe(200);
  const r=await submit(new Request("http://localhost",{method:"POST",headers:{"Idempotency-Key":"first"},
    body:JSON.stringify({message:"I paid but SQL Basics is locked"})}),learner);
  expect((await r.json()).caseId).toBe(rows[0].case_id);
  expect(await requests(learner)).toHaveLength(1);
});
test("two scans count three distinct failed orders and never enqueue repairs",async()=>{
  await query("UPDATE payments SET amount_refunded=1 WHERE school_id=$1 AND order_id=$2",[school,a.purchases[1].orderId]);
  await transaction(seedRun);
  await tick(b.schoolId);
  await tick();
  expect((await query("SELECT * FROM incidents")).rowCount).toBe(0);
  await transaction(seedRun);
  await tick();
  await tick();
  expect((await query("SELECT * FROM cases WHERE school_id=$1 AND monitor_only",[school])).rowCount).toBe(3);
  expect((await query("SELECT * FROM detections WHERE school_id=$1 AND incident_id IS NOT NULL",[school])).rowCount).toBe(3);
  expect((await query("SELECT school_id FROM incidents")).rows).toEqual([{school_id:school}]);
  expect((await query("SELECT paused_group($1,$2) p",[school,a.primary.lineId])).rows[0].p).toBe(true);
  const id=(await query("SELECT id FROM incidents")).rows[0].id;
  const manager=await login(3);
  expect(await incident(learner,id)).toBeNull();
  expect((await incident(await login(2),id))?.affected).toHaveLength(3);
  expect(await lift(await login(2),id,"Reviewed group")).toBe(false);
  expect(await lift(manager,id,"  ")).toBe(false);
  expect(await lift(manager,id,"Reviewed group")).toBe(true);
  await tick();
  expect((await query("SELECT paused_group($1,$2) p",[school,a.primary.lineId])).rows[0].p).toBe(false);
  for(const table of ["tasks","operations","enrolments","inbox_messages"])
    expect((await query("SELECT * FROM "+table)).rowCount).toBe(0);
});

test("a pause established after policy blocks a ready repair before the grant",async()=>{
  const {decideCase}=await import("../../src/server/cases");
  const {repair,fixtureControls}=await import("../../src/server/repair");
  const scope={schoolId:school,caseId:a.caseId,expectedVersion:1};
  expect((await decideCase(scope,learner,{},fixtureControls)).state).toBe("READY");
  await transaction(seedRun);
  await transaction(seedRun);
  await tick();
  expect(await repair({caseId:a.caseId,expectedVersion:4})).toEqual({kind:"handoff"});
  expect((await query("SELECT * FROM operations")).rowCount).toBe(0);
});

test("tuple cursor spans tied order dates and rechecks the overlapping window",async()=>{
  for(let i=0;i<24;i++) await transaction(seedRun);
  expect(await scan(school)).toBe(25);
  expect(await scan(school)).toBe(0);
  expect(await scan(school,true)).toBe(1);
  expect(await scan(school,true)).toBe(25);
  expect((await query("SELECT * FROM monitor_tasks WHERE school_id=$1",[school])).rowCount).toBe(26);
});

test("a recent capture yields until grace expiry and re-reads the payment",async()=>{
  const start=+fixtureClock.now();
  const clock=vi.spyOn(fixtureClock,"now");
  const orderId=a.purchases[1].orderId;
  await query("UPDATE payments SET captured_at=$3 WHERE school_id=$1 AND order_id=$2",[school,orderId,new Date(start)]);
  await ingest({schoolId:school,orderId,mode:"fixture",eventId:"fresh"});
  await processMonitor(school);
  clock.mockReturnValue(new Date(start+119000));
  expect(await processMonitor(school)).toBe(false);
  await query("UPDATE payments SET refund_pending=true WHERE school_id=$1 AND order_id=$2",[school,orderId]);
  clock.mockReturnValue(new Date(start+120000));
  expect(await processMonitor(school)).toBe(true);
  expect((await query("SELECT * FROM detections")).rowCount).toBe(0);
});

test("a failure outside the ten-minute window stays an individual review",async()=>{
  await query("UPDATE job_history SET observed_at=observed_at+interval '11 minutes' WHERE school_id=$1",[school]);
  for(let i=0;i<3;i++) await transaction(seedRun);
  await tick();
  expect((await query("SELECT * FROM detections WHERE incident_id IS NOT NULL")).rowCount).toBe(3);
});

test("source uncertainty backs off and exhausts the task without inferring payment",async()=>{
  const start=+fixtureClock.now();
  const clock=vi.spyOn(fixtureClock,"now");
  await query("UPDATE payments SET status='unknown' WHERE school_id=$1 AND order_id=$2",[school,a.primary.orderId]);
  await ingest({schoolId:school,orderId:a.primary.orderId,mode:"fixture",eventId:"invalid-source"});
  for(const seconds of [0,5,15]) {
    clock.mockReturnValue(new Date(start+seconds*1000));
    expect(await processMonitor(school)).toBe(true);
    expect(await processMonitor(school)).toBe(false);
  }
  clock.mockReturnValue(new Date(start+60000));
  expect(await processMonitor(school)).toBe(false);
  expect((await query("SELECT attempts FROM monitor_tasks")).rows).toEqual([{attempts:3}]);
  expect((await query("SELECT * FROM detections")).rowCount).toBe(0);
});
