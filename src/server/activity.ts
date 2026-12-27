import "server-only";
import { query } from "./db";
import { getClock } from "./clock";
import { lessonOne } from "./lesson";
import type { Session } from "./sessions";

const actions:Record<string,[string,string,string]>={
  monitor_review:["Order monitor","Payment and enrolment","Missing access assigned for review"],
  reported:["Intake","Learner request","Request received"],
  reply:["Intake","Learner reply","Reply received"],
  duplicate_report:["Intake","Owned order","Linked another report to this case"],
  identified:["Identity service","School account","Account confirmed"],
  investigating:["Investigator","Order records","Started a fresh check"],
  decided:["Policy service","Investigation","Policy evaluated"],
  review_requested:["Policy service","Proposal","Requested a manager decision"],
  review_decision:["Manager","Approval ledger","Decision recorded"],
  executing:["Repair service","Original order line","Started conditional grant"],
  verifying:["Repair service","Grant ledger","Grant recorded for independent checks"],
  agent_verification:["Verifier","Payment, enrolment and lesson","Checked repair evidence"],
  notice_pending:["Verifier","Lesson probe","Lesson verified, awaiting delivery"],
  closed:["Inbox service","Delivery receipt","Confirmed delivery and closed case"],
  reopened:["Intake","Learner reply","Reopened for investigation"],
  handoff:["Case service","Case record","Assigned for manual review"],
  outcome_unknown:["Repair service","Operation ledger","Checking uncertain outcome"],
};
const reasons:Record<string,string>={
  JOB_FAILED:"Matched a failed enrolment job", APPROVED:"Manager approval matched current evidence",
  REFUND:"Refund recorded", REFUND_PENDING:"Refund pending", UNKNOWN_CAUSE:"No confirmed cause",
  RESTRICTED_COURSE:"Course requires manager review", ALREADY_ACTIVE:"Access already available",
  INVALID_APPROVAL:"Facts or deadline changed", NOTICE_FAILED:"Inbox delivery failed",
  MISSING_DATA:"Required records unavailable", DENIED:"Lesson permission denied",
};

type EventRow={sequence:number;kind:string;at:Date;reason:string|null;source:string|null;fallback:boolean};
export async function activity(s:Session,id:string,sequence:number) {
  if (s.role==="learner") throw Error("Staff only");
  const keys=[s.schoolId,id];
  const {rows}=await query<EventRow>(`SELECT e.sequence,e.kind,e.occurred_at AS at,
    e.details->'agents'->'audit' @> '[{"mode":"fallback_simulation"}]' AS fallback,
    coalesce(e.details->'decision'->>'reason',e.details->>'reason',e.details->>'status') AS reason,
    (SELECT string_agg(DISTINCT f->>'source',', ' ORDER BY f->>'source')
      FROM jsonb_array_elements(v.value->'sources') f) AS source
    FROM case_events e LEFT JOIN evidence v ON v.school_id=e.school_id AND v.case_id=e.case_id
      AND v.id::text=e.details->'decision'->'evidenceRefs'->>0
    WHERE e.school_id=$1 AND e.case_id=$2 AND e.sequence<=$3 ORDER BY e.sequence`,[...keys,sequence]);
  const events=rows.map(e=>{
    const [actor,source,title]=actions[e.kind]??["Case service","Case history","Case updated"];
    const reason=e.reason && /^[a-zA-Z_]{1,45}$/.test(e.reason)?
      reasons[e.reason]??e.reason.toLowerCase().replaceAll("_"," "):null;
    const sources=e.source?.split(", ").map(name=>name==="payment"?"payments":name);
    return {sequence:e.sequence,at:e.at,actor,source:sources?[...new Set(sources)].join(", "):source,
      title,reason,fallback:e.fallback};
  });
  const {rows:[r]}=await query(`SELECT o.id AS grant_id,p.status,p.amount_refunded,p.refund_pending,p.disputed,
    n.id IS NOT NULL AS exact,m.receipt_ref,
    (SELECT count(*) FROM payments other WHERE other.school_id=c.school_id
      AND other.order_id=l.order_id AND other.captured)>1 AS conflicting,
    (SELECT e.value->>'reason' FROM evidence e WHERE e.school_id=c.school_id AND e.case_id=c.id
      AND e.source IN ('lesson_probe','delivery_probe') AND e.value->>'operationId'=o.id::text
      AND e.value->>'resourceId'=$3 AND e.value->>'learnerId'=c.learner_id::text
      ORDER BY observed_at DESC LIMIT 1) AS permission
    FROM cases c LEFT JOIN order_lines l ON l.school_id=c.school_id AND l.id=c.trusted_order_line_id
    LEFT JOIN operations o ON o.school_id=c.school_id AND o.case_id=c.id AND o.status='succeeded'
    LEFT JOIN payments p ON p.school_id=c.school_id AND p.order_id=l.order_id AND (p.id=o.payment_id OR o.id IS NULL)
    LEFT JOIN enrolments n ON n.school_id=c.school_id AND n.order_line_id=l.id AND (o.id IS NULL OR n.id=o.enrolment_id)
      AND n.learner_id=c.learner_id AND n.active AND n.term_start<=$4 AND n.term_end>$4
    LEFT JOIN inbox_messages m ON m.school_id=c.school_id AND m.case_id=c.id AND m.learner_id=c.learner_id
      AND m.purpose='repair' AND m.delivered_at IS NOT NULL
    WHERE c.school_id=$1 AND c.id=$2 ORDER BY p.captured DESC LIMIT 1`,[...keys,lessonOne.lessonId,getClock().now()]);
  const payment=r.conflicting?"Multiple captures":r.disputed?"Disputed":r.amount_refunded>0?"Refund recorded":r.refund_pending?"Refund pending":
    ["captured","authorized","created","failed","refunded"].includes(r.status)?r.status:"Unconfirmed";
  return {events,receipt:[
    ["Payment",payment],["Grant",r.grant_id?"grant-••"+r.grant_id.slice(-8):"None recorded"],
    ["Enrolment read-back",r.exact?"Original term active":"Not confirmed"],
    ["Last lesson proof",r.permission==="ALLOWED"?"Allowed":"Not verified"],
    ["Inbox receipt",r.receipt_ref?"receipt-••"+r.receipt_ref.slice(-8):"Not delivered"],
  ]};
}
