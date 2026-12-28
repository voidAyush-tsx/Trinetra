import "server-only";
import {randomUUID} from "node:crypto";
import type {PoolClient} from "pg";
import {z} from "zod";
import {getConfig} from "./config";
import {getClock} from "./clock";
import {query,transaction} from "./db";
import {seedRun} from "./fixtures";
import {lessonOne} from "./lesson";
import {demoEnabled} from "./local";
import {disposable,ingest} from "./monitor";
import type {Session} from "./sessions";

export const scenarios=z.enum(["FAILED_JOB","DUPLICATE","LOST_RESPONSE","BLOCK_LESSON","PENDING",
  "PARTIAL_REFUND","APPROVAL_EXPIRY","REFUND_WHILE_WAITING","INBOX_DOWN","THREE_FAILURES"]);
const start=z.strictObject({scenario:scenarios});
const inject=z.strictObject({fault:z.enum(["EXPIRE","REFUND","DUPLICATE"])});

export async function presenter(headers:Headers) {
  return demoEnabled(headers) && getConfig().ENABLE_DEMO_CONTROLS && await disposable();
}

async function allowed(s:Session) {
  return s.role==="manager" && s.schoolId===lessonOne.schoolId &&
    getConfig().ENABLE_DEMO_CONTROLS && await disposable();
}

export async function startRun(s:Session,input:unknown) {
  const parsed=start.safeParse(input);
  if(!parsed.success || !await allowed(s)) return null;
  const {scenario}=parsed.data;
  const id=randomUUID(), school=s.schoolId;
  await transaction(async c=>{
    for(let n=0;n<(scenario==="THREE_FAILURES"?3:1);n++) {
      const learner=await seedRun(c);
      const keys=[school,learner.id];
      await c.query(`INSERT INTO demo_runs(school_id,learner_id,id,scenario) VALUES ($1,$2,$3,$4)`,
        [...keys,n?randomUUID():id,scenario]);
      const order=(await c.query("SELECT id FROM orders WHERE school_id=$1 AND learner_id=$2",keys)).rows[0].id;
      // Separate synthetic deployments keep prior scenarios out of this group.
      await c.query("UPDATE job_history SET job_version=$3 WHERE school_id=$1 AND order_id=$2",
        [school,order,"demo-"+id]);
      if(scenario==="THREE_FAILURES") {
        await c.query("INSERT INTO monitor_tasks(school_id,order_id,run_at) VALUES ($1,$2,$3)",[school,order,getClock().now()]);
      } else if(scenario==="PENDING") {
        await c.query("UPDATE payments SET status='authorized',captured=false,captured_at=NULL WHERE school_id=$1 AND order_id=$2 AND provider_mode='fixture'",[school,order]);
      } else if(scenario==="PARTIAL_REFUND") {
        await c.query("UPDATE payments SET amount_refunded=100 WHERE school_id=$1 AND order_id=$2 AND provider_mode='fixture'",[school,order]);
      } else if(scenario==="REFUND_WHILE_WAITING") {
        await c.query("UPDATE order_lines SET requires_review=true WHERE school_id=$1 AND order_id=$2",[school,order]);
      } else if(scenario==="APPROVAL_EXPIRY") {
        // Unknown cause requires a genuine proposal without changing the shared policy.
        await c.query("UPDATE job_history SET failure_code='unknown' WHERE school_id=$1 AND order_id=$2",[school,order]);
      }
    }
  });
  return {id,scenario,learnerPath:"/demo?run="+id};
}

export async function applyFault(s:Session,id:string,input:unknown) {
  const body=inject.safeParse(input);
  if(!body.success || !z.uuid().safeParse(id).success || !await allowed(s)) return false;
  const {fault}=body.data;
  const school=s.schoolId, now=getClock().now();
  const order=await transaction(async c=>{
    const row=(await c.query(`SELECT r.scenario,r.learner_id,l.order_id,k.id,k.state FROM demo_runs r
      JOIN order_lines l ON l.school_id=r.school_id AND l.learner_id=r.learner_id
      JOIN cases k ON k.school_id=l.school_id AND k.trusted_order_line_id=l.id AND NOT k.monitor_only
      WHERE r.school_id=$1 AND r.id=$2 AND r.fault IS NULL FOR UPDATE OF r,k`,[school,id])).rows[0];
    if(!row) return null;
    if(fault==="DUPLICATE" && row.scenario==="DUPLICATE") {
      const copy=await c.query(`INSERT INTO case_triggers(school_id,learner_id,case_id,source,source_ref,report,received_at)
        SELECT school_id,learner_id,case_id,'api',$3,report,$4 FROM case_triggers
        WHERE school_id=$1 AND case_id=$2 AND source='api' LIMIT 1`,[school,row.id,id,now]);
      if(!copy.rowCount) return null;
      await c.query("INSERT INTO case_events(school_id,case_id,kind,occurred_at) VALUES ($1,$2,'duplicate_report',$3)",[school,row.id,now]);
    } else if(row.state!=="awaiting_approval") return null;
    else if(fault==="EXPIRE" && row.scenario==="APPROVAL_EXPIRY") {
      const result=await c.query(`UPDATE approvals a SET deadline_at=$3 FROM proposals p WHERE p.school_id=$1
        AND p.case_id=$2 AND a.school_id=p.school_id AND a.proposal_id=p.id AND a.status='pending'`,[school,row.id,now]);
      if(!result.rowCount) return null;
    } else if(fault==="REFUND" && row.scenario==="REFUND_WHILE_WAITING") {
      await c.query("UPDATE payments SET amount_refunded=100 WHERE school_id=$1 AND order_id=$2 AND provider_mode='fixture'",[school,row.order_id]);
    } else return null;
    if(fault!=="DUPLICATE") await c.query(`UPDATE tasks SET run_at=$3 WHERE school_id=$1 AND case_id=$2
      AND kind='workflow' AND completed_at IS NULL`,[school,row.id,now]);
    await c.query("UPDATE demo_runs SET fault=$3 WHERE school_id=$1 AND id=$2",[school,id,fault]);
    return row.order_id;
  });
  if(order && fault==="DUPLICATE") {
    const event={schoolId:school,mode:"fixture",orderId:order,eventId:"duplicate-"+id};
    await ingest(event);
    await ingest(event);
  }
  return !!order;
}

export async function runAccount(id:string) {
  if(!z.uuid().safeParse(id).success || !getConfig().ENABLE_DEMO_CONTROLS || !await disposable()) return;
  return (await query<{id:string;label:string;role:"learner"}>(`SELECT a.id,a.ref AS label,a.role FROM demo_runs r
    JOIN accounts a ON a.school_id=r.school_id AND a.id=r.learner_id AND a.role='learner'
    WHERE r.school_id=$1 AND r.id=$2`,[lessonOne.schoolId,id])).rows[0];
}

export async function transport(c:PoolClient,school:string,learner:string) {
  if(getConfig().CLOCK_MODE!=="fixture" || !getConfig().ENABLE_DEMO_CONTROLS) return;
  return (await c.query(`SELECT scenario FROM demo_runs WHERE school_id=$1 AND learner_id=$2
    AND current_schema() ~ '^(browser|evidence|demo)_[a-f0-9]{32}$'`,[school,learner])).rows[0]?.scenario;
}
