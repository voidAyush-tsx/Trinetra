import { StateSchema } from "@langchain/langgraph";
import { z } from "zod";
import { query } from "../server/db";
import type { Lease } from "../server/lease";

export const schema = new StateSchema({
  caseId:z.uuid(), schoolId:z.uuid(), learnerId:z.uuid(), lineId:z.uuid().nullable(),
  version:z.number(), status:z.string(), evidenceRevision:z.string().nullable(),
  decision:z.string().nullable(), reason:z.string(), operationId:z.uuid().nullable(),
  pendingTask:z.string().nullable(), attempts:z.number(), proposal:z.uuid().nullable(),
  intent:z.string().nullable(), identified:z.boolean(), tools:z.array(z.string()), diagnosis:z.string().nullable(),
});
export type State = typeof schema.State;

export async function snapshot(l:Lease) {
  const {rows:[row]} = await query<State>(`SELECT c.id AS "caseId",c.school_id AS "schoolId",
    c.learner_id AS "learnerId",c.trusted_order_line_id AS "lineId",c.version,c.state AS status,c.reason,
    ev.details->'decision'->>'kind' AS decision,e.source_revision AS "evidenceRevision",
    (SELECT o.id FROM operations o WHERE o.school_id=c.school_id AND o.case_id=c.id
      AND o.status='succeeded' ORDER BY o.created_at DESC LIMIT 1) AS "operationId",
    (SELECT p.id FROM proposals p WHERE p.school_id=c.school_id AND p.case_id=c.id
      AND p.case_version=CASE WHEN c.state='ready' THEN c.version-2 ELSE c.version END LIMIT 1) AS proposal,
    (SELECT t.kind FROM tasks t WHERE t.school_id=c.school_id AND t.case_id=c.id
      AND t.kind <> 'workflow' AND t.completed_at IS NULL ORDER BY t.run_at LIMIT 1) AS "pendingTask"
    FROM cases c LEFT JOIN LATERAL (SELECT details FROM case_events v WHERE v.school_id=c.school_id
      AND v.case_id=c.id AND kind='decided' ORDER BY sequence DESC LIMIT 1) ev ON true
    LEFT JOIN evidence e ON e.school_id=c.school_id AND e.case_id=c.id AND e.id::text=ev.details->'decision'->'evidenceRefs'->>0
    WHERE c.school_id=$1 AND c.id=$2 AND c.version=$3`,[l.schoolId,l.caseId,l.version]);
  if (!row) throw Error("Case changed");
  return { ...row, attempts:l.attempts };
}
