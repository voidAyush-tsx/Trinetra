import "server-only";
import { query } from "./db";
import type { Session } from "./sessions";

export async function staffRecords(session: Session) {
  if (session.role !== "operator" && session.role !== "manager") return null;
  const cases = await query<{ id: string; ref: string; state: string; updated_at: Date; agent_mode: string | null }>(
    `SELECT c.id,c.ref,c.state,c.updated_at,(
       SELECT CASE WHEN e.details->'agents'->'audit' @> '[{"mode":"fallback_simulation"}]' THEN 'Fallback simulation'
         WHEN e.details->'agents'->'audit' @> '[{"mode":"openai"}]' THEN 'OpenAI'
         ELSE 'Fixture simulation' END
       FROM case_events e WHERE e.school_id=c.school_id AND e.case_id=c.id AND e.details ? 'agents'
       ORDER BY e.sequence DESC LIMIT 1) AS agent_mode
     FROM cases c WHERE c.school_id=$1 ORDER BY c.updated_at DESC`,
    [session.schoolId]);
  const proposals = session.role === "manager" ? await query<{ ref: string; action: string; policy_version: number }>(
    `SELECT c.ref, p.action, p.policy_version FROM proposals p
     JOIN cases c ON c.school_id=p.school_id AND c.id=p.case_id
     WHERE p.school_id=$1 ORDER BY p.created_at DESC`, [session.schoolId]) : null;
  return { cases: cases.rows, proposals: proposals?.rows };
}
