import "server-only";
import {randomUUID} from "node:crypto";
import type {PoolClient} from "pg";
import {z} from "zod";
import {merchantLine} from "./adapters/school";
import {binding} from "./adapters/razorpay";
import {fingerprint,withFixtureReads} from "./adapters/shared";
import {getClock} from "./clock";
import {getConfig} from "./config";
import {query,transaction} from "./db";
import {collect,classify} from "./investigate";

export async function disposable() {
  const env=getConfig();
  return env.APP_ENV==="test" && env.CLOCK_MODE==="fixture" &&
    /^(browser|evidence|demo)_[a-f0-9]{32}$/.test((await query("SELECT current_schema() AS name")).rows[0].name);
}

const event=z.strictObject({schoolId:z.uuid(),mode:z.literal("fixture"),orderId:z.uuid(),
  eventId:z.string().regex(/^[\w-]{1,100}$/)});

// The event is a wake-up signal, never payment proof.
export async function ingest(input:unknown) {
  if(!await disposable()) throw Error("Fixture inbox disabled");
  const e=event.parse(input);
  return enqueue(e,"fixture-gateway",null);
}

// Called only after raw-body authentication. Nothing in the payload supplies scope.
export function receiveTestEvent(eventId:string) {
  const b=binding();
  return enqueue({schoolId:b.school,mode:"razorpay_test",orderId:b.order,eventId},b.account,fingerprint(b));
}

function enqueue(e:{schoolId:string;orderId:string;eventId:string;mode:"fixture"|"razorpay_test"},
  account:string,link:string|null) {
  return transaction(async c=>{
    const result=await c.query(`WITH accepted AS (
      INSERT INTO webhook_events(school_id,provider_account,provider_mode,provider_event_ref,order_id,received_at,ack_http_status,link_hash)
      VALUES ($1,$6,$2,$3,$4,$5,200,$7) ON CONFLICT (school_id,provider_account,provider_mode,provider_event_ref) DO NOTHING RETURNING school_id,id,order_id)
      INSERT INTO monitor_tasks(school_id,event_id,order_id,run_at)
      SELECT school_id,id,order_id,$5 FROM accepted`,[e.schoolId,e.mode,e.eventId,e.orderId,getClock().now(),account,link]);
    return result.rowCount===1;
  });
}

// Repeat the last 48 hours, including orders with no event or local payment.
// Fixed upper watermark and tuple cursor avoid starvation on timestamp ties.
export async function scan(school:string,explicit=false) {
  if(explicit && !await disposable()) throw Error("Test tick disabled");
  const now=getClock().now();
  return transaction(async c=>{
    await c.query("INSERT INTO scan_cursors(school_id,due_at) VALUES ($1,$2) ON CONFLICT DO NOTHING",[school,now]);
    const cursor=(await c.query(`SELECT * FROM scan_cursors WHERE school_id=$1 AND (due_at<=$2 OR $3)
      FOR UPDATE SKIP LOCKED`,[school,now,explicit])).rows[0];
    if(!cursor) return 0;
    const until=cursor.until_at??now;
    const rows=(await c.query(`SELECT id,purchased_at FROM orders WHERE school_id=$1
      AND purchased_at BETWEEN $2::timestamptz-interval '48 hours' AND $2
      AND ($3::timestamptz IS NULL OR (purchased_at,id)>($3,$4)) ORDER BY purchased_at,id LIMIT 26`,
    [school,until,cursor.last_at,cursor.last_id])).rows;
    const page=rows.slice(0,25);
    const more=rows.length>25;
    const last=more?page[24]:null;
    await c.query(`INSERT INTO monitor_tasks(school_id,order_id,run_at)
      SELECT $1,id,$2 FROM unnest($3::uuid[]) id ON CONFLICT DO NOTHING`,[school,now,page.map(r=>r.id)]);
    await c.query(`UPDATE scan_cursors SET due_at=$2,last_at=$3,last_id=$4,until_at=$5 WHERE school_id=$1`,
      [school,new Date(+now+(more?5000:300000)),last?.purchased_at,last?.id,more?until:null]);
    return page.length;
  });
}

async function detect(c:PoolClient,school:string,order:string,now:Date) {
  const line=await merchantLine(school,order);
  if(!line) return;
  const facts=await collect(line,60000);
  const reason=classify(line,facts,now.toISOString());
  if(reason==="MISSING_DATA") throw Error("Retry unavailable source");
  const payment=facts.details[0];
  if(!["JOB_FAILED","UNKNOWN_CAUSE"].includes(reason) || facts.enrolment.kind!=="known" ||
    facts.enrolment.value!=="absent" || payment?.kind!=="known" || !payment.value.capturedAt ||
    line.start>now.toISOString() || line.end<=now.toISOString() || facts.lesson.kind!=="known" ||
    facts.lesson.value.releaseAt>now.toISOString() || !facts.lesson.value.published ||
    facts.lesson.value.preview || facts.lesson.value.prerequisite) return;
  const due=new Date(Date.parse(payment.value.capturedAt)+120000);
  if(due>now) return due;
  await c.query("SELECT id FROM accounts WHERE school_id=$1 AND id=$2 FOR UPDATE",[school,line.learnerId]);
  const job=reason==="JOB_FAILED"?(await c.query(`SELECT j.course_id::text||':'||j.job_version AS key,
    j.observed_at,w.ack_http_status FROM job_history j JOIN webhook_events w
    ON w.school_id=j.school_id AND w.id=j.webhook_id WHERE j.school_id=$1 AND j.order_line_id=$2
    AND j.status='failed' AND j.observed_at<=$3 AND w.received_at<=$3 ORDER BY j.observed_at DESC,j.id LIMIT 1`,[school,line.lineId,now])).rows[0]:null;
  const owner=(await c.query("SELECT id FROM accounts WHERE school_id=$1 AND role='operator' ORDER BY id LIMIT 1",[school])).rows[0].id;
  let id=(await c.query(`SELECT id FROM cases WHERE school_id=$1 AND trusted_order_line_id=$2
    AND closed_at IS NULL FOR UPDATE`,[school,line.lineId])).rows[0]?.id;
  if(!id) {
    id=randomUUID();
    await c.query(`INSERT INTO cases(school_id,id,ref,learner_id,state,owner_id,reason,trusted_order_line_id,
      matched_at,created_at,updated_at,handoff_team,monitor_only,course_hint)
      VALUES ($1,$2,$3,$4,'handoff',$5,$6,$7,$8,$8,$8,'support',true,$9)`,
    [school,id,"case-"+randomUUID().slice(0,12),line.learnerId,owner,reason,line.lineId,now,line.courseId]);
  }
  const added=await c.query(`INSERT INTO detections AS d(school_id,order_id,case_id,group_key,failed_at,checked_at,acknowledgement)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(school_id,order_id) DO UPDATE SET
    group_key=excluded.group_key,failed_at=excluded.failed_at,checked_at=excluded.checked_at,
    acknowledgement=excluded.acknowledgement WHERE d.group_key IS NULL AND excluded.group_key IS NOT NULL`,
  [school,order,id,job?.key,job?.observed_at,now,job?.ack_http_status]);
  if(!added.rowCount) return;
  await c.query(`INSERT INTO case_events(school_id,case_id,kind,occurred_at,details)
    SELECT school_id,id,'monitor_review',$3,jsonb_build_object('reason',$4::text,'owner',owner_id)
    FROM cases WHERE school_id=$1 AND id=$2`,[school,id,now,reason]);
  if(!job) return;
  await c.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[school,job.key]);
  // Attach only members of a qualifying window. Older, isolated failures
  // in the same deployment must not inflate the affected count.
  const windows=`SELECT failed_at,lag(failed_at,2) OVER(ORDER BY failed_at) AS first
    FROM detections d WHERE school_id=$1 AND group_key=$2 AND (incident_id IS NULL OR EXISTS (
      SELECT 1 FROM incidents i WHERE i.school_id=d.school_id AND i.id=d.incident_id AND i.closed_at IS NULL))`;
  await c.query(`INSERT INTO incidents(school_id,group_key,opened_at,owner_id)
    SELECT $1,$2,$3,$4 WHERE EXISTS (SELECT 1 FROM (${windows}) w
      WHERE w.failed_at-w.first<=interval '10 minutes') ON CONFLICT DO NOTHING`,[school,job.key,now,owner]);
  await c.query(`UPDATE detections d SET incident_id=i.id FROM incidents i WHERE d.school_id=$1
    AND d.group_key=$2 AND d.incident_id IS NULL AND i.school_id=d.school_id
    AND i.group_key=d.group_key AND i.closed_at IS NULL AND EXISTS (SELECT 1 FROM (${windows}) w
      WHERE w.failed_at-w.first<=interval '10 minutes' AND d.failed_at BETWEEN w.first AND w.failed_at)`,
  [school,job.key]);
}

// Local fixture reads share a short transaction. The savepoint preserves the
// retry budget on source errors. A crashed worker rolls the claim back.
export async function processMonitor(school:string) {
  if(getConfig().PAYMENTS_MODE==="razorpay_test") return processTestEvent(school);
  const now=getClock().now();
  return transaction(async c=>{
    const t=(await c.query(`SELECT * FROM monitor_tasks t WHERE school_id=$1 AND done_at IS NULL
      AND (event_id IS NULL OR EXISTS (SELECT 1 FROM webhook_events w WHERE w.school_id=t.school_id
        AND w.id=t.event_id AND w.provider_mode='fixture'))
      AND attempts<3 AND run_at<=$2 ORDER BY run_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,[school,now])).rows[0];
    if(!t) return false;
    await c.query("SAVEPOINT detection");
    try {
      await c.query("SET LOCAL statement_timeout='1500ms'");
      const due=await withFixtureReads(c,()=>detect(c,school,t.order_id,now));
      await c.query("UPDATE monitor_tasks SET done_at=$3,run_at=coalesce($4,run_at) WHERE school_id=$1 AND id=$2",
        [school,t.id,due?null:now,due]);
    } catch(error) {
      await c.query("ROLLBACK TO detection");
      await c.query("UPDATE monitor_tasks SET attempts=attempts+1,run_at=$3 WHERE school_id=$1 AND id=$2",
        [school,t.id,new Date(+now+5000*2**t.attempts)]);
      if(getConfig().APP_ENV==="test") console.warn("Monitor retry",error instanceof Error?error.name:"unknown");
    }
    return true;
  });
}

// Claim briefly and fence completion with the returned deadline. A worker
// crash leaves a reclaimable task. No provider I/O under database locks.
async function processTestEvent(school:string) {
  const b=binding();
  if(b.school!==school) return false;
  const now=getClock().now();
  const {rows:[task]}=await query(`WITH candidate AS (
    SELECT t.id FROM monitor_tasks t JOIN webhook_events w ON w.school_id=t.school_id AND w.id=t.event_id
    WHERE t.school_id=$1 AND t.order_id=$2 AND w.provider_account=$3 AND w.provider_mode='razorpay_test'
      AND w.link_hash=$4 AND t.done_at IS NULL AND t.run_at<=$5 ORDER BY t.run_at LIMIT 1 FOR UPDATE OF t SKIP LOCKED)
    UPDATE monitor_tasks t SET run_at=$5::timestamptz+interval '30 seconds' FROM candidate x
    WHERE t.school_id=$1 AND t.id=x.id RETURNING t.id,t.run_at`,[school,b.order,b.account,fingerprint(b),now]);
  if(!task) return false;
  const line=await merchantLine(school,b.order);
  if(!line || line.lineId!==b.line) throw Error("Order link unavailable");
  const facts=await collect(line,60000);
  const detail=facts.details[0];
  const issue=facts.payments.kind==="unknown"?facts.payments.reason:
    detail?.kind==="unknown"?detail.reason:!detail?"INCOMPLETE":"RISK_UNAVAILABLE";
  const status=detail?.kind==="known"?detail.value.status:null;
  const refunded=detail?.kind==="known"?detail.value.amountRefunded>0:null;
  return transaction(async c=>{
    const at=getClock().now();
    const done=await c.query(`UPDATE monitor_tasks SET done_at=$4 WHERE school_id=$1 AND id=$2
      AND run_at=$3 AND done_at IS NULL AND run_at>$4`,[school,task.id,task.run_at,at]);
    if(!done.rowCount) return false;
    await c.query("SELECT id FROM accounts WHERE school_id=$1 AND id=$2 FOR UPDATE",[school,line.learnerId]);
    let id=(await c.query(`SELECT id FROM cases WHERE school_id=$1 AND trusted_order_line_id=$2
      AND closed_at IS NULL FOR UPDATE`,[school,b.line])).rows[0]?.id;
    if(!id) {
      const created=await c.query(`INSERT INTO cases(school_id,ref,learner_id,state,owner_id,reason,
        trusted_order_line_id,matched_at,created_at,updated_at,handoff_team,monitor_only,course_hint)
        SELECT $1,$2,$3,'handoff',id,$4,$5,$6,$6,$6,'billing',true,$7 FROM accounts
        WHERE school_id=$1 AND role='operator' ORDER BY id LIMIT 1 RETURNING id`,
      [school,"case-"+randomUUID().slice(0,12),line.learnerId,issue,b.line,at,line.courseId]);
      id=created.rows[0].id;
    }
    await c.query(`INSERT INTO case_events(school_id,case_id,kind,occurred_at,details)
      VALUES ($1,$2,'test_payment_read',$3,$4)`,[school,id,at,{reason:issue,status,refunded}]);
    return true;
  });
}
