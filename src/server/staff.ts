import "server-only";
import { query } from "./db";
import type { Session } from "./sessions";

export async function staffRecords(session: Session) {
  if (session.role !== "operator" && session.role !== "manager") return null;
  const cases = await query<{ ref: string; state: string; updated_at: Date }>(
    "SELECT ref, state, updated_at FROM cases WHERE school_id=$1 ORDER BY updated_at DESC",
    [session.schoolId]);
  const proposals = session.role === "manager" ? await query<{ ref: string; action: string; policy_version: number }>(
    `SELECT c.ref, p.action, p.policy_version FROM proposals p
     JOIN cases c ON c.school_id=p.school_id AND c.id=p.case_id
     WHERE p.school_id=$1 ORDER BY p.created_at DESC`, [session.schoolId]) : null;
  return { cases: cases.rows, proposals: proposals?.rows };
}
