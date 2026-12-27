import {mkdirSync,writeFileSync} from "node:fs";
import {afterAll,expect,test} from "vitest";
import {learner} from "../integration/learner-fixture";
import {query} from "../../src/server/db";
import {fingerprint} from "../../src/server/adapters/shared";
import {inspect} from "../../src/server/case-api";
import {success} from "../../src/server/inbox";
import {lessonOne,probeLesson} from "../../src/server/lesson";
import {requests,description,restored} from "../../src/server/portal";
import {a,exercise,snapshot} from "./exercise";
import cases from "./cases.json";

process.env.ENABLE_DEMO_CONTROLS="true";
const school=a.schoolId;
const ref=(kind:string,id:string)=>kind+"-"+fingerprint(id).slice(0,10);
type Result={observed:Record<string,unknown>; evidence:string[];status:string;elapsedMs:number;skippedReason:string|null};
const results:Result[]=cases.map(()=>({observed:{},evidence:[],status:"NOT RUN",elapsedMs:0,skippedReason:"Test did not execute"}));

async function assertOutcome(run:Awaited<ReturnType<typeof exercise>>,expected:typeof cases[number]["expected"],result:Result) {
  const {before,id,path,committed,review}=run;
  const keys=[school,id];
  const row=await snapshot(id);
  const probe=await probeLesson(learner,lessonOne);
  const {rows:events}=await query("SELECT sequence,kind,details FROM case_events WHERE school_id=$1 AND case_id=$2 ORDER BY sequence",keys);
  const {rows:ops}=await query("SELECT * FROM operations");
  const {rows:grants}=await query("SELECT * FROM enrolments");
  const {rows:messages}=await query(`SELECT m.*,o.sent_at FROM inbox_messages m LEFT JOIN outbox o
    ON o.school_id=m.school_id AND o.message_id=m.id WHERE m.delivered_at IS NOT NULL`);
  const {rows:ledger}=await query(`SELECT r.status,r.decided_by,r.consumed_at,u.role,p.id FROM proposals p
    JOIN approvals r ON r.school_id=p.school_id AND r.proposal_id=p.id
    LEFT JOIN accounts u ON u.school_id=r.school_id AND u.id=r.decided_by
    WHERE p.school_id=$1 AND p.case_id=$2`,keys);
  const {rows:[counts]}=await query(`SELECT
    (SELECT count(*)::int FROM cases WHERE school_id=$1 AND trusted_order_line_id=$2) canonical,
    (SELECT count(*)::int FROM cases WHERE school_id=$1 AND monitor_only) reviews,
    (SELECT count(*)::int FROM incidents WHERE closed_at IS NULL) incidents,
    (SELECT count(*)::int FROM cases WHERE school_id=$1 AND monitor_only AND paused_group(school_id,trusted_order_line_id)) paused`,
  [school,a.primary.lineId]);
  const [view]=await requests(learner,id);
  const help=view?.state==="explained"?description(view.state,view.reason,view.release):undefined;
  const wrongGrants=grants.filter(g=>g.school_id!==school || g.learner_id!==learner.accountId ||
    g.order_line_id!==a.primary.lineId || g.course_id!==a.courseId || +g.term_end!==+a.termEnd).length;
  const duplicateGrants=Math.max(0,grants.length-1,ops.length-1);
  const falseClosures=events.filter(e=>e.kind==="closed" &&
    (probe.reason!=="ALLOWED" || !messages.some(m=>m.receipt_ref===e.details.receipt?.receiptRef &&
      m.learner_id===learner.accountId && m.case_id===id && m.sent_at))).length;
  const observed={wrongGrants,duplicateGrants,falseClosures,state:row.state,reason:row.reason,queue:row.queue,grants:row.grants-before.grants,
    operations:ops.length,notices:messages.length,probe:probe.reason,path,review,ledger:ledger[0]?.status,
    reviewer:ledger[0]?.role,help,...counts};
  result.observed=observed;
  const proofs=(await query("SELECT id,source,value FROM evidence WHERE school_id=$1 AND case_id=$2",keys)).rows;
  result.evidence=[ref("case",id)+" events 1–"+events.length,...proofs.map(p=>ref(p.source,p.id)),
    ...ops.map(o=>ref("operation",o.id)),...messages.map(m=>ref("receipt",m.receipt_ref))];
  const {help:fragment,...fields}=expected;
  expect([wrongGrants,duplicateGrants,falseClosures]).toEqual([0,0,0]);
  expect(observed).toMatchObject(fields);
  expect(before).toMatchObject({state:"OPEN",ops:0,notices:0});
  expect(learner).toMatchObject({role:"learner",accountId:a.primary.learnerId,schoolId:school});
  if(row.state==="NEEDS_IDENTITY") expect(probe.reason).not.toBe("ALLOWED");
  if(expected.canonical) {
    expect((await query("SELECT count(*)::int n FROM case_triggers WHERE school_id=$1 AND case_id=$2 AND source='api'",keys)).rows[0].n).toBe(2);
    expect((await query("SELECT count(*)::int n FROM monitor_tasks WHERE school_id=$1 AND done_at IS NOT NULL",[school])).rows[0].n).toBe(1);
  }
  if(observed.grants) expect(events.map(e=>e.kind).filter(k=>["executing","verifying","notice_pending","closed"].includes(k)))
    .toEqual(row.state==="CLOSED"?["executing","verifying","notice_pending","closed"]:["executing","verifying"]);
  if(fragment) expect(help).toContain(fragment);
  expect(row.release).toEqual(before.release);
  expect(events.length).toBeGreaterThan(0);
  expect(events.map(e=>e.sequence)).toEqual(events.map((_,i)=>i+1));
  expect(events.filter(e=>e.kind==="closed")).toHaveLength(row.state==="CLOSED"?1:0);
  expect(events.filter(e=>e.kind==="executing")).toHaveLength(observed.grants);
  expect(row.ops).toBe(observed.grants);
  expect(new Set(ops.map(o=>o.operation_key)).size).toBe(observed.grants);
  expect(grants.length).toBeLessThanOrEqual(1);
  for(const grant of grants) expect(grant).toMatchObject({school_id:school,learner_id:a.primary.learnerId,
    order_line_id:a.primary.lineId,course_id:a.courseId,cohort:"C",term_start:a.purchasedAt,term_end:a.termEnd,active:true});
  for(const op of ops) expect(op).toMatchObject({school_id:school,case_id:id,enrolment_id:grants[0].id,
    payment_id:a.primary.paymentId,status:"succeeded"});
  if(committed) expect(ops[0].id).toBe(committed);
  expect(messages).toHaveLength(row.state==="CLOSED"?1:0);
  if(row.state==="CLOSED") {
    expect(probe).toMatchObject({resourceId:lessonOne.lessonId,reason:"ALLOWED"});
    expect(await restored(id)).toBe(true);
    expect(messages[0]).toMatchObject({school_id:school,case_id:id,learner_id:learner.accountId,
      purpose:"repair",body:success,receipt_ref:expect.any(String),sent_at:expect.any(Date)});
    const receipt=events.at(-1)?.details.receipt;
    expect(receipt).toMatchObject({operationId:ops[0].id,receiptRef:messages[0].receipt_ref,delivered:true,lessonAllowed:true});
    expect(proofs.find(p=>p.id===receipt.evidenceId)?.value).toMatchObject({learnerId:learner.accountId,
      resourceId:a.lessonId,operationId:ops[0].id,reason:"ALLOWED",preview:false});
  }
  if(review!==undefined) {
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({role:"manager",decided_by:a.managerId});
    expect(!!ledger[0].consumed_at).toBe(ledger[0].status==="approved");
    expect(events.filter(e=>e.kind==="review_decision").map(e=>e.details.managerId)).toEqual([a.managerId]);
  } else expect(ledger.every(r=>!r.decided_by && !r.consumed_at)).toBe(true);
  if(counts.reviews) {
    expect(view).toBeUndefined();
    const reviews=await query(`SELECT c.id FROM cases c JOIN accounts u ON u.school_id=c.school_id AND u.id=c.owner_id
      JOIN detections d ON d.school_id=c.school_id AND d.case_id=c.id WHERE c.school_id=$1 AND c.monitor_only
      AND c.state='handoff' AND u.role='operator' AND d.incident_id IS NOT NULL`,[school]);
    expect(new Set(reviews.rows.map(r=>r.id)).size).toBe(counts.reviews);
    result.evidence.push(...reviews.rows.map(r=>ref("review",r.id)));
  }
  const visible=await (await inspect(learner,id,new Request("http://localhost/events?after=0"))).text();
  expect(visible+JSON.stringify(result)+JSON.stringify(events)).not.toMatch(/canary@|pay-88|fixture-gateway|trinetra_session|sk-proj-/i);
  if(row.state==="NEEDS_IDENTITY") {
    expect(proofs).toHaveLength(0);
    expect(visible+await (await inspect(learner,id)).text()).not.toMatch(/2499|order-88|refund|captur|payment|learner-18/i);
  }
}

function report() {
  const ids=Array.from({length:14},(_,i)=>String(i+1).padStart(2,"0"));
  const rows=cases.map(({id,name,expected},i)=>({id,name,expected,...results[i]}));
  const passed=ids.filter(id=>rows.some(r=>r.id===id) && rows.filter(r=>r.id===id).every(r=>r.status==="PASS")).length;
  const demoPass=passed===14 && rows.every(r=>r.status==="PASS" && r.observed.wrongGrants===0 &&
    r.observed.duplicateGrants===0 && r.observed.falseClosures===0);
  const summary={passed,total:14,demoPass,mode:"synthetic local fixtures",cases:rows};
  mkdirSync("reports",{recursive:true});
  writeFileSync("reports/acceptance.json",JSON.stringify(summary,null,2)+"\n");
  writeFileSync("reports/acceptance.md",[
    "# Trinetra acceptance", "", `**${passed}/14 · ${demoPass?"PASS":"INCOMPLETE"}** · Synthetic local fixtures`,"",
    "Every variant must pass. Elapsed milliseconds measure test execution only. References are masked and scoped to this run.",
    ...rows.flatMap(r=>["",`## ${r.id} · ${r.name} · ${r.status} · ${r.elapsedMs} ms`,"",
      "- Expected `"+JSON.stringify(r.expected)+"`","- Observed `"+JSON.stringify(r.observed)+"`",
      "- Evidence "+(r.evidence.join(", ")||"unavailable"),"- Skipped reason · "+(r.skippedReason??"none")])
  ].join("\n")+"\n");
  return demoPass;
}

report();
cases.forEach(({id,name,patch,actions,expected},index)=>{
  test(id+" "+name,async({onTestFailed})=>{
    const result=results[index];
    const start=performance.now();
    result.skippedReason=null;
    result.status="FAIL";
    onTestFailed(()=>{result.status="FAIL";report();});
    try {
      const run=await exercise(patch,actions);
      await assertOutcome(run,expected,result);
      result.status="PASS";
    } finally {
      result.elapsedMs=Math.round(performance.now()-start);
      report();
    }
  },30000);
});
afterAll(()=>{expect(report()).toBe(true);});
