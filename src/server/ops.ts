import "server-only";
import { z } from "zod";
import { getClock } from "./clock";
import { query } from "./db";
import { progress, success } from "./inbox";
import type { Session } from "./sessions";

const day = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",day:"numeric",month:"long",year:"numeric"});
const mask = (kind:string, value:string|null) => value ? kind+"-••"+value.slice(value.length>12?-6:-2) : "Unmatched";

type Review = {
  id:string; caseId:string; version:number; status:string; reason:string; title:string; learner:string;
  policy:number; end:Date; observed:Date; expires:Date; remaining:number; enrolled:boolean; ref:string;
};

export async function reviews(s:Session, caseId?:string, history=false) {
  if (s.role!=="manager") return [];
  const at=getClock().now();
  const {rows}=await query<Review>(`SELECT a.id,c.id AS "caseId",c.ref,p.case_version AS version,p.reason,
    p.policy_version AS policy,p.term_end AS end,co.title,u.ref AS learner,v.observed_at AS observed,
    a.deadline_at AS expires, floor(1000*extract(epoch FROM least(a.deadline_at-$2::timestamptz,
      p.wall_deadline-clock_timestamp())))::float8 AS remaining,
    CASE WHEN a.consumed_at IS NOT NULL THEN 'consumed' ELSE a.status END AS status,
    EXISTS (SELECT 1 FROM enrolments n WHERE n.school_id=c.school_id AND n.learner_id=c.learner_id
      AND n.course_id=p.course_id AND n.active AND n.term_start<=$2 AND n.term_end>$2) AS enrolled
    FROM cases c JOIN proposals p ON p.school_id=c.school_id AND p.case_id=c.id
    JOIN approvals a ON a.school_id=p.school_id AND a.proposal_id=p.id
    JOIN accounts u ON u.school_id=p.school_id AND u.id=p.learner_id
    JOIN courses co ON co.school_id=p.school_id AND co.id=p.course_id
    JOIN case_events e ON e.school_id=c.school_id AND e.case_id=c.id AND e.case_version=p.case_version
    JOIN evidence v ON v.school_id=c.school_id AND v.case_id=c.id AND v.id::text=e.details->'decision'->'evidenceRefs'->>0
    WHERE c.school_id=$1 AND ($4::boolean OR ($3::uuid IS NULL AND c.state='awaiting_approval' AND p.case_version=c.version
      AND a.status='pending') OR c.id=$3)
    ORDER BY a.deadline_at,p.case_version`,[s.schoolId,at,caseId,history]);
  return rows.map(r=>({
    id:r.id,caseId:r.caseId,ref:mask("case",r.ref),expectedVersion:r.version,
    proposal:`Grant ${r.title} to ${r.learner.replace("-"," ")} through ${day.format(new Date(+r.end-1))}`,
    policy:r.policy,reason:r.reason,existingAccess:r.enrolled?"Active enrolment":"No active enrolment",
    status:r.remaining<=0 && ["pending","approved"].includes(r.status)?"expired":r.status,
    remainingMs:Math.max(0,r.remaining),expiresAt:r.expires,observedAt:r.observed,
    evidenceAgeSeconds:Math.max(0,Math.floor((+at - +r.observed)/1000)),
  }));
}

function nextAction(team:string,reason:string,active:boolean) {
  if (team==="billing") return "Check the payment, refund and dispute history before authorising any repair.";
  if (reason==="REVIEW_DECLINED") return "Review the manager’s decision and contact the learner before reconsidering access.";
  if (reason==="NOTICE_FAILED") return "Check inbox delivery and the receipt. Do not repeat the grant.";
  if (active) return "Inspect Lesson 1 permissions for cohort C before replying. Do not repeat the grant.";
  return "Confirm the learner, original term and failed check before reconsidering access.";
}

export async function staffCase(s:Session,id:string) {
  if (s.role==="learner" || !z.uuid().safeParse(id).success) return null;
  const {rows:[c]}=await query(`SELECT c.ref,c.state,c.monitor_only,c.event_count,c.version,c.reason,c.handoff_team,c.updated_at,o.ref AS order_ref,
    (SELECT (e.details->'decision'->>'policyVersion')::int FROM case_events e WHERE e.school_id=c.school_id
      AND e.case_id=c.id AND e.kind='decided' ORDER BY sequence DESC LIMIT 1) AS policy,
    (SELECT d.checked_at FROM detections d WHERE d.school_id=c.school_id AND d.case_id=c.id LIMIT 1) AS detected,
    ARRAY(SELECT e.observed_at FROM evidence e WHERE e.school_id=c.school_id AND e.case_id=c.id
      ORDER BY e.observed_at DESC LIMIT 8) AS times,
    ARRAY(SELECT x.status FROM operations x WHERE x.school_id=c.school_id AND x.case_id=c.id ORDER BY created_at) AS ops,
    EXISTS(SELECT 1 FROM enrolments n WHERE n.school_id=c.school_id AND n.order_line_id=l.id AND n.active
      AND n.term_start<=$3 AND $3<n.term_end) AS active,
    EXISTS(SELECT 1 FROM inbox_messages m WHERE m.school_id=c.school_id AND m.case_id=c.id
      AND m.purpose='repair' AND m.delivered_at IS NOT NULL AND m.receipt_ref IS NOT NULL) AS delivered
    FROM cases c LEFT JOIN order_lines l ON l.school_id=c.school_id AND l.id=c.trusted_order_line_id
    LEFT JOIN orders o ON o.school_id=l.school_id AND o.id=l.order_id
    WHERE c.school_id=$1 AND c.id=$2`,[s.schoolId,id,getClock().now()]);
  if (!c) return null;
  const last = (await reviews(s,id)).sort((a,b)=>b.expectedVersion-a.expectedVersion)[0];
  return {
    ref:mask("case",c.ref),orderRef:mask("order",c.order_ref),state:String(c.state).toUpperCase(),
    sequence:Number(c.event_count),version:c.version,updatedAt:c.updated_at,policy:c.policy,evidenceTimes:(c.detected?[c.detected,...c.times]:c.times) as Date[],
    operations:(c.ops as string[]).map(status=>"Grant · "+status),
    existingAccess:c.active?"Active enrolment":"No active enrolment",
    lastSafeMessage:c.state==="closed" && c.delivered?success:progress,
    handoff:c.state==="handoff"?{
      queue:c.handoff_team ?? "support",failedChecks:[String(c.reason)],
      nextAction:c.monitor_only && c.handoff_team!=="billing"?"Review the captured payment and missing enrolment. Ask the learner to sign in and report the issue for a fresh check.":nextAction(c.handoff_team,c.reason,c.active),
    }:null,
    review:last && {...last,canDecide:c.state==="awaiting_approval" && last.expectedVersion===c.version
      && last.status==="pending" && !c.active},
  };
}
