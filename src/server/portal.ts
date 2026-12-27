import "server-only";
import { z } from "zod";
import type { Session } from "./sessions";
import { query } from "./db";
import { localTime } from "./clock";
import { lessonOne } from "./lesson";
import { verify } from "./verify";

type Order = {course:string; title:string; cohort:string; ref:string; amount:number; currency:string; start:Date; end:Date};
export async function ownedCourses(s:Session) {
  if (s.role!=="learner") return [];
  return (await query<Order>(`SELECT l.course_id AS course,c.title,l.cohort,o.ref,l.amount_paise AS amount,
    l.currency,l.term_start AS start,l.term_end AS end FROM order_lines l
    JOIN orders o ON o.school_id=l.school_id AND o.id=l.order_id AND o.learner_id=l.learner_id
    JOIN courses c ON c.school_id=l.school_id AND c.id=l.course_id
    WHERE l.school_id=$1 AND l.learner_id=$2 AND l.course_id=$3 ORDER BY o.purchased_at DESC`,
  [s.schoolId,s.accountId,lessonOne.courseId])).rows;
}

export async function restored(id:string) {
  const checks=(await verify(id,true).catch(()=>null))?.checks;
  if (!(checks?.currentPayment && checks.exactEnrolment && checks.paidLesson && checks.repair && checks.noticeReceipt)) return false;
  return (await query("SELECT 1 FROM cases WHERE school_id=$1 AND id=$2 AND state='closed'",
    [lessonOne.schoolId,id])).rowCount===1;
}

type RequestRow={release:Date|null;id:string;ref:string;state:string;sequence:number;updated:Date;opened:Date;reason:string};
export async function requests(s:Session,id?:string) {
  if (s.role!=="learner" || (id!==undefined && !z.uuid().safeParse(id).success)) return [];
  return (await query<RequestRow>(`SELECT c.id,c.ref,c.state,c.event_count AS sequence,c.updated_at AS updated,
    c.created_at AS opened,c.reason,
    CASE WHEN c.reason='RELEASE_LATER' THEN greatest(l.term_start,t.release_at) END AS release
    FROM cases c LEFT JOIN order_lines l ON l.school_id=c.school_id AND l.id=c.trusted_order_line_id
      AND l.learner_id=c.learner_id
    LEFT JOIN lessons t ON t.school_id=l.school_id AND t.course_id=l.course_id AND t.id=$4 WHERE c.school_id=$1 AND c.learner_id=$2 AND NOT c.monitor_only
    AND ($3::uuid IS NULL OR c.id=$3) AND ($3::uuid IS NOT NULL OR EXISTS (SELECT 1 FROM case_triggers t
      WHERE t.school_id=c.school_id AND t.case_id=c.id AND t.learner_id=c.learner_id AND t.source='api'))
    ORDER BY c.updated_at DESC,c.event_count DESC`,[s.schoolId,s.accountId,id,lessonOne.lessonId])).rows;
}

export function description(state:string,reason:string,release?:Date|null) {
  switch(state) {
    case "open": return "Your request has been received.";
    case "identified": case "investigating": case "waiting_payment": return "Checking your payment";
    case "awaiting_approval": return "Waiting for a school manager";
    case "ready": case "executing": case "verifying": return "Checking your lesson access";
    case "notice_pending": return "We’re preparing your inbox update.";
    case "needs_identity": return "Please check you’re signed in with the account used for your order.";
    case "explained": return reason==="RELEASE_LATER"?
      (release?"Lesson 1 is scheduled for "+localTime(release)+".":"This lesson is scheduled for later."):
      reason==="PREREQUISITE"?"Complete the required lesson first.":"Try signing in again with your purchase account.";
    default: return "We’re checking why the lesson is still locked.";
  }
}
