import "server-only";
import { query } from "./db";
import type { Session } from "./sessions";

export async function staffRecords(session: Session) {
  if (session.role !== "operator" && session.role !== "manager") return null;
  const cases = await query<{ id: string; ref: string; state: string; owner:string; issue:string; sequence:number; created:Date; updated_at: Date; agent_mode: string | null }>(
    `SELECT c.id,c.ref,c.state,c.updated_at,c.created_at AS created,c.event_count AS sequence,
     a.ref AS owner,coalesce(co.title,'Course') || ' access' AS issue,(
       SELECT CASE WHEN e.details->'agents'->'audit' @> '[{"mode":"fallback_simulation"}]' THEN 'Fallback simulation'
         WHEN e.details->'agents'->'audit' @> '[{"mode":"openai"}]' THEN 'OpenAI'
         ELSE 'Fixture simulation' END
       FROM case_events e WHERE e.school_id=c.school_id AND e.case_id=c.id AND e.details ? 'agents'
       ORDER BY e.sequence DESC LIMIT 1) AS agent_mode
     FROM cases c JOIN accounts a ON a.school_id=c.school_id AND a.id=c.owner_id
     LEFT JOIN order_lines l ON l.school_id=c.school_id AND l.id=c.trusted_order_line_id
     LEFT JOIN courses co ON co.school_id=c.school_id AND co.id=l.course_id
     WHERE c.school_id=$1 ORDER BY c.updated_at DESC,c.event_count DESC,c.id`,
    [session.schoolId]);
  const proposals = session.role === "manager" ? await query<{ ref: string; action: string; policy_version: number }>(
    `SELECT c.ref, p.action, p.policy_version FROM proposals p
     JOIN cases c ON c.school_id=p.school_id AND c.id=p.case_id
     WHERE p.school_id=$1 AND p.case_version IS NULL ORDER BY p.created_at DESC`, [session.schoolId]) : null;
  return { cases: cases.rows, proposals: proposals?.rows };
}

// Event counts only increase. One poll covers the whole school, including new reports.
export async function queueSequence(s:Session) {
  if (s.role==="learner") throw Error("Staff only");
  return (await query<{n:number}>("SELECT coalesce(sum(event_count),0)::int n FROM cases WHERE school_id=$1",
    [s.schoolId])).rows[0].n;
}
