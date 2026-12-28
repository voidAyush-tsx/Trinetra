import {measured} from "@/server/telemetry";
import "server-only";
import { randomUUID } from "node:crypto";
import { getClock } from "../server/clock";
import { query,transaction } from "../server/db";
import { activeLease,type Lease } from "../server/lease";
import { lessonOne } from "../server/lesson";
import { checkpoint } from "./checkpoint";
import { invokeWorkflow } from "./graph";

const {schoolId} = lessonOne;

// Older commands may already have queued a verification before the graph
// worker was installed. Give those cases the same single leased run.
export async function claim() {
  const now = getClock().now();
  return transaction(async client => {
    await client.query(`INSERT INTO tasks(school_id,case_id,kind,run_at)
      SELECT t.school_id,t.case_id,'workflow',min(t.run_at) FROM tasks t
      JOIN cases c ON c.school_id=t.school_id AND c.id=t.case_id
      WHERE t.school_id=$1 AND t.kind IN ('verify_access','deliver_notice','policy_recheck')
        AND t.completed_at IS NULL AND t.run_at<=$2 AND c.state IN ('verifying','notice_pending','waiting_payment')
        AND NOT EXISTS (SELECT 1 FROM tasks w WHERE w.school_id=t.school_id AND w.case_id=t.case_id
          AND w.kind='workflow' AND w.completed_at IS NULL)
      GROUP BY t.school_id,t.case_id ON CONFLICT DO NOTHING`,[schoolId,now]);
    const result = await client.query<Lease>(`WITH candidate AS (
        SELECT t.school_id,t.id,c.version FROM tasks t JOIN cases c ON c.school_id=t.school_id AND c.id=t.case_id
        WHERE t.school_id=$1 AND t.kind='workflow' AND t.completed_at IS NULL AND (t.run_at<=$2 OR
          (c.state='awaiting_approval' AND t.failures=0 AND EXISTS (SELECT 1 FROM proposals p
            WHERE p.school_id=t.school_id AND p.case_id=t.case_id AND p.case_version=c.version
              AND p.wall_deadline<=clock_timestamp())))
          AND (t.lease_expires_at IS NULL OR t.lease_expires_at<=clock_timestamp())
        ORDER BY t.run_at,t.id LIMIT 1 FOR UPDATE OF t SKIP LOCKED)
      UPDATE tasks t SET lease_owner=$3,lease_expires_at=clock_timestamp()+interval '12 seconds',attempts=attempts+1
      FROM candidate x WHERE t.school_id=x.school_id AND t.id=x.id RETURNING t.school_id AS "schoolId",
        t.id,t.case_id AS "caseId",t.task_key AS thread,t.lease_owner AS token,t.review_ref AS "reviewRef",
        t.attempts,x.version`,[schoolId,now,randomUUID()]);
    return result.rows[0] ?? null;
  });
}

// No browser thread or grant fields. The reference must point to a current,
// unconsumed manager decision. Policy and execution both check it again.
export async function resumeReview(caseId:string,approvalId:string) {
  const updated = await query(`UPDATE tasks t SET review_ref=a.id,run_at=$4
    FROM cases c JOIN proposals p ON p.school_id=c.school_id AND p.case_id=c.id AND p.case_version=c.version
    JOIN approvals a ON a.school_id=p.school_id AND a.proposal_id=p.id
    JOIN accounts m ON m.school_id=a.school_id AND m.id=a.decided_by AND m.role='manager'
    WHERE c.school_id=$1 AND c.id=$2 AND c.state='awaiting_approval' AND a.id=$3
      AND p.action='grant' AND a.status='approved' AND a.consumed_at IS NULL
      AND a.decided_at BETWEEN p.created_at AND $4 AND a.deadline_at>$4
      AND t.school_id=c.school_id AND t.case_id=c.id AND t.kind='workflow' AND t.completed_at IS NULL`,
  [schoolId,caseId,approvalId,getClock().now()]);
  if (updated.rowCount!==1) throw Error("Review unavailable");
}

async function release(l:Lease, failed:boolean) {
  const at = getClock().now();
  await query(`UPDATE tasks t SET lease_owner=NULL,lease_expires_at=NULL,
    failures=CASE WHEN $5 THEN t.failures+1 ELSE 0 END,
    completed_at=CASE WHEN NOT $5 AND c.state IN ('closed','handoff','explained','needs_identity') THEN $4::timestamptz END,
    review_ref=CASE WHEN $5 OR (c.state='awaiting_approval' AND t.review_ref IS DISTINCT FROM $6) THEN t.review_ref END,
    run_at=CASE WHEN $5 THEN $4::timestamptz+interval '1 second'*least(60,power(2,least(t.failures,6)))
      WHEN c.state='awaiting_approval' AND t.review_ref IS NOT DISTINCT FROM $6 THEN coalesce((
        SELECT a.deadline_at FROM proposals p JOIN approvals a ON a.school_id=p.school_id AND a.proposal_id=p.id
        WHERE p.school_id=c.school_id AND p.case_id=c.id AND p.case_version=c.version LIMIT 1),$4)
      ELSE coalesce((SELECT min(d.run_at) FROM tasks d WHERE d.school_id=c.school_id AND d.case_id=c.id
        AND d.completed_at IS NULL AND d.kind IN ('verify_access','deliver_notice','policy_recheck')),$4) END
    FROM cases c WHERE t.school_id=$1 AND t.id=$2 AND t.completed_at IS NULL AND t.lease_owner=$3 AND t.lease_expires_at>clock_timestamp()
      AND c.school_id=t.school_id AND c.id=t.case_id AND ($5 OR c.version=$7)`,
  [schoolId,l.id,l.token,at,failed,l.reviewRef,l.version]);
}

export async function runOne(afterCommit?:()=>void) {
  await checkpoint();
  const l = await claim();
  if (!l) return false;
  const heartbeat = setInterval(() => {
    void query(`UPDATE tasks SET lease_expires_at=clock_timestamp()+interval '12 seconds'
      WHERE school_id=$1 AND id=$2 AND lease_owner=$3 AND lease_expires_at>clock_timestamp()`,
    [schoolId,l.id,l.token]).catch(()=>{ /* The commit fence will reject expired work. */ });
  },4000);
  try {
    await measured("task",l.caseId,()=>activeLease.run(l,()=>invokeWorkflow(l,afterCommit)));
    await release(l,false);
    return true;
  } catch (error) {
    await release(l,true);
    throw error;
  } finally {
    clearInterval(heartbeat);
  }
}
