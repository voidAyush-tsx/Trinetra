import "server-only";
import {z} from "zod";
import {getClock} from "./clock";
import {query} from "./db";
import type {Session} from "./sessions";

export async function incident(s:Session,id:string) {
  if(s.role==="learner" || !z.uuid().safeParse(id).success) return null;
  const group=(await query<{opened_at:Date;closed_at:Date|null;owner:string;title:string;version:string}>(`SELECT i.opened_at,i.closed_at,a.ref AS owner,co.title,
    split_part(i.group_key,':',2) AS version FROM incidents i
    JOIN accounts a ON a.school_id=i.school_id AND a.id=i.owner_id
    JOIN courses co ON co.school_id=i.school_id AND co.id::text=split_part(i.group_key,':',1)
    WHERE i.school_id=$1 AND i.id=$2`,[s.schoolId,id])).rows[0];
  if(!group) return null;
  const affected=(await query<{id:string;ref:string;failed:Date;checked:Date;ack:number|null;owner:string}>(`
    SELECT c.id,right(c.ref,6) AS ref,d.failed_at AS failed,d.checked_at AS checked,
    d.acknowledgement AS ack,a.ref AS owner FROM detections d
    JOIN cases c ON c.school_id=d.school_id AND c.id=d.case_id
    JOIN accounts a ON a.school_id=c.school_id AND a.id=c.owner_id
    WHERE d.school_id=$1 AND d.incident_id=$2 ORDER BY d.failed_at,c.id`,[s.schoolId,id])).rows;
  return {...group,affected};
}

// A lift removes only the group interlock. No case, task or approval is replayed.
export async function lift(s:Session,id:string,input:unknown) {
  const reason=z.string().trim().min(5).max(300).safeParse(input);
  if(!reason.success || !z.uuid().safeParse(id).success || s.role!=="manager") return false;
  const result=await query(`UPDATE incidents i SET closed_at=$5,lifted_by=$3,lift_reason=$6
    FROM accounts a JOIN sessions s ON s.school_id=a.school_id AND s.account_id=a.id
    WHERE i.school_id=$1 AND i.id=$2 AND i.closed_at IS NULL AND a.school_id=i.school_id
      AND a.id=$3 AND a.role='manager' AND s.id=$4 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()`,
  [s.schoolId,id,s.accountId,s.sessionId,getClock().now(),reason.data]);
  return result.rowCount===1;
}
