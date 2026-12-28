import {measured} from "@/server/telemetry";
import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { viewer } from "./auth-request";
import { fingerprint } from "./adapters/shared";
import { getConfig } from "./config";
import { getClock } from "./clock";
import { query,transaction } from "./db";
import { inbox, progress } from "./inbox";
import { lessonOne } from "./lesson";
import { lock,save } from "./cases";
import type { Session } from "./sessions";

const message = z.string().trim().min(1).max(2000);
const complaint = z.strictObject({message,courseHint:z.uuid().optional()});
const reply = z.strictObject({message});
export const json = (data: unknown,status=200) => Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export const error = (status:number) => json({error:"Request unavailable"},status);
const accepted = (caseId:string) => json({caseId,statusUrl:`/api/cases/${caseId}`},202);

export async function api(request:Request, action:(session:Session)=>Promise<Response>, mutationRole:"learner"|"manager"="learner") {
  return measured("http",undefined,()=>handle(request,action,mutationRole),
    response=>response.ok?"ok":response.status>=500?"error":"refused");
}

async function handle(request:Request, action:(session:Session)=>Promise<Response>, mutationRole:"learner"|"manager") {
  const mutation = request.method === "POST";
  if (mutation && request.headers.get("origin") !== getConfig().APP_ORIGIN) return error(403);
  const account = await viewer();
  if (!account) return error(401);
  if (mutation && account.role !== mutationRole) return error(403);
  if (mutation && request.headers.get("content-type")?.split(";")[0] !== "application/json") return error(422);
  const limit = await query(`INSERT INTO api_limits AS a VALUES ($1,$2,$3,date_trunc('minute',clock_timestamp()),1)
    ON CONFLICT (school_id,account_id,mutation) DO UPDATE SET window_start=excluded.window_start,
    requests=CASE WHEN a.window_start=excluded.window_start THEN a.requests+1 ELSE 1 END RETURNING requests`,
  [account.schoolId,account.accountId,mutation]);
  if (limit.rows[0].requests > (mutation ? 20 : 180)) return error(429);
  try {
    return await action(account);
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "23505") return error(409);
    throw cause;
  }
}

export async function submit(request:Request,s:Session) {
  const key = request.headers.get("Idempotency-Key");
  const body = complaint.safeParse(await request.json().catch(()=>null));
  if (!key || !/^[!-~]{1,128}$/.test(key) || !body.success) return error(422);
  const who = [s.schoolId,s.accountId];
  const hash = fingerprint(key);
  const payload = fingerprint(body.data);
  return transaction(async client => {
    // Serialize only this learner's submissions. A hint may narrow ownership,
    // never supply the entitlement key.
    await client.query("SELECT id FROM accounts WHERE school_id=$1 AND id=$2 FOR UPDATE",who);
    const prior = (await client.query(`SELECT case_id,payload_hash FROM submissions
      WHERE school_id=$1 AND learner_id=$2 AND key_hash=$3`,[...who,hash])).rows[0];
    if (prior) return prior.payload_hash===payload ? accepted(prior.case_id) : error(409);
    const hint = body.data.courseHint ?? null;
    const lines = await client.query(`SELECT l.id,l.course_id,(SELECT count(*)::int FROM order_lines x
      WHERE x.school_id=l.school_id AND x.order_id=l.order_id) AS n FROM order_lines l
      JOIN orders o ON o.school_id=l.school_id AND o.id=l.order_id AND o.learner_id=l.learner_id
      WHERE l.school_id=$1 AND l.learner_id=$2 AND ($3::uuid IS NULL OR l.course_id=$3) FOR SHARE OF l,o`,
    [...who,hint]);
    const line = lines.rowCount===1 && lines.rows[0].n===1 && lines.rows[0].course_id===lessonOne.courseId
      ? lines.rows[0].id : null;
    const existing = (await client.query(`SELECT id,monitor_only,version FROM cases WHERE school_id=$1 AND learner_id=$2
      AND trusted_order_line_id=$3 AND closed_at IS NULL FOR UPDATE`,[...who,line])).rows[0];
    const id = existing?.id ?? randomUUID();
    const at = getClock().now();
    if (existing?.monitor_only) {
      const scope={schoolId:s.schoolId,caseId:id,expectedVersion:existing.version};
      await client.query("UPDATE cases SET monitor_only=false WHERE school_id=$1 AND id=$2",[s.schoolId,id]);
      await save(client,scope,await lock(client,scope),{type:"REOPENED"},at);
    } else if (!existing) {
      const created = await client.query(`INSERT INTO cases(school_id,learner_id,id,ref,state,reason,owner_id,
        created_at,updated_at,trusted_order_line_id,matched_at,course_hint)
        SELECT $1,$2,$3,$4,'open','unverified_report',id,$5,$5,$6,
          CASE WHEN $6::uuid IS NOT NULL THEN $5::timestamptz END,$7
        FROM accounts WHERE school_id=$1 AND role='operator' ORDER BY id LIMIT 1`,
      [...who,id,"case-"+randomUUID().slice(0,12),at,line,hint]);
      if (!created.rowCount) return error(503);
      await client.query("INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'workflow',$3)",[s.schoolId,id,at]);
    }
    await client.query("INSERT INTO submissions VALUES ($1,$2,$3,$4,$5)",[...who,hash,payload,id]);
    await client.query(`INSERT INTO case_triggers(school_id,learner_id,case_id,source,source_ref,report,received_at)
      VALUES ($1,$2,$3,'api',$4,$5,$6)`,[...who,id,fingerprint([s.accountId,hash]),body.data.message,at]);
    await client.query("INSERT INTO case_events(school_id,case_id,kind,occurred_at) VALUES ($1,$2,$3,$4)",
      [s.schoolId,id,existing?"duplicate_report":"reported",at]);
    return accepted(id);
  });
}

export async function inspect(s:Session,id:string,request?:Request) {
  if (!z.uuid().safeParse(id).success) return error(404);
  const row = (await query(`SELECT ref,state,version,reason,updated_at,event_count FROM cases
    WHERE school_id=$1 AND id=$2 AND ($3::uuid IS NULL OR (learner_id=$3 AND NOT monitor_only))`,
  [s.schoolId,id,s.role==="learner"?s.accountId:null])).rows[0];
  if (!row) return error(404);
  const staff = s.role!=="learner";
  if (!request) return json({caseId:id,ref:row.ref,state:row.state.toUpperCase(),version:row.version,
    updatedAt:row.updated_at,sequence:row.event_count,...(staff?{reason:row.reason}:row.state==="handoff"?{message:progress}:{})});
  const params = new URL(request.url).searchParams;
  const after = params.get("after") ?? "0";
  if (!/^\d{1,9}$/.test(after) || params.getAll("after").length>1) return error(422);
  const result = await query(`SELECT sequence,kind,occurred_at AS "occurredAt",details->>'to' AS state
    FROM case_events WHERE school_id=$1 AND case_id=$2 AND sequence>$3 ORDER BY sequence LIMIT 100`,
  [s.schoolId,id,Number(after)]);
  return json({events:result.rows});
}

export async function replyTo(request:Request,s:Session,id:string) {
  if (!z.uuid().safeParse(id).success) return error(404);
  const key=request.headers.get("Idempotency-Key");
  if (key!==null && !/^[!-~]{1,128}$/.test(key)) return error(422);
  const body = reply.safeParse(await request.json().catch(()=>null));
  if (!body.success) return error(422);
  return transaction(async client => {
    const row = (await client.query("SELECT state,version FROM cases WHERE school_id=$1 AND id=$2 AND learner_id=$3 AND NOT monitor_only FOR UPDATE",
      [s.schoolId,id,s.accountId])).rows[0];
    if (!row) return error(404);
    const sourceRef=key?fingerprint([s.accountId,id,key]):randomUUID();
    const prior=await client.query(`SELECT report FROM case_triggers WHERE school_id=$1 AND learner_id=$2
      AND case_id=$3 AND source='reply' AND source_ref=$4`,[s.schoolId,s.accountId,id,sourceRef]);
    if (prior.rowCount) return prior.rows[0].report===body.data.message?accepted(id):error(409);
    const scope = {schoolId:s.schoolId,caseId:id,expectedVersion:row.version};
    const at = getClock().now();
    if (["closed","explained","handoff"].includes(row.state)) {
      await save(client,scope,await lock(client,scope),{type:"REOPENED"},at);
    }
    await client.query(`INSERT INTO case_triggers(school_id,case_id,learner_id,source,source_ref,report,received_at)
      VALUES ($1,$2,$3,'reply',$4,$5,$6)`,[s.schoolId,id,s.accountId,sourceRef,body.data.message,at]);
    await client.query("INSERT INTO case_events(school_id,case_id,kind,occurred_at) VALUES ($1,$2,'reply',$3)",[s.schoolId,id,at]);
    return accepted(id);
  });
}

export async function messages(s:Session) {
  if (s.role!=="learner") return error(403);
  return json({messages:(await inbox(s)).map(({body,link})=>({body,link}))});
}
