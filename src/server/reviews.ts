import "server-only";
import { z } from "zod";
import { evaluatePolicy } from "../domain/policy";
import { fingerprint } from "./adapters/shared";
import { lock, save } from "./cases";
import { getClock } from "./clock";
import { getConfig } from "./config";
import { query, transaction } from "./db";
import { lessonOne } from "./lesson";
import { currentPolicy } from "./queries";
import { fixtureControls, lockSources, reread, subjectFor } from "./repair";
import type { Session } from "./sessions";

const input = z.strictObject({
  action: z.enum(["APPROVE","DECLINE"]),
  expectedVersion: z.int().positive(),
  reason: z.string().trim().min(1).max(500).regex(/^[^\p{Cc}]+$/u),
});
const result = (code:number, outcome:string) => ({code,outcome});

export async function decideReview(s:Session, id:string, key:string|null, body:unknown) {
  if (s.role!=="manager") return result(403,"Forbidden");
  if (!z.uuid().safeParse(id).success) return result(404,"Unavailable");
  const parsed = input.safeParse(body);
  if (!parsed.success || !key || !/^[!-~]{1,128}$/.test(key)) return result(422,"Invalid request");
  const { action,expectedVersion,reason } = parsed.data;
  const { schoolId,accountId } = s;
  const who = [schoolId,accountId,fingerprint(key)];
  const payload = fingerprint([id,parsed.data]);
  const {rows:[target]} = await query(`SELECT p.case_id FROM approvals a JOIN proposals p
    ON p.school_id=a.school_id AND p.id=a.proposal_id WHERE a.school_id=$1 AND a.id=$2`,[schoolId,id]);
  if (!target || schoolId!==lessonOne.schoolId) return result(404,"Unavailable");
  const caseId:string = target.case_id;
  const learner = await subjectFor(caseId);
  return transaction(async client => {
    // Serialize key reuse across cases, then serialize reviewers on the case.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[fingerprint(who)]);
    const manager = await client.query(`SELECT 1 FROM accounts m JOIN sessions s
      ON s.school_id=m.school_id AND s.account_id=m.id WHERE m.school_id=$1 AND m.id=$2
      AND m.role='manager' AND s.id=$3 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
      FOR SHARE OF m,s`,[schoolId,accountId,s.sessionId]);
    if (!manager.rowCount) return result(403,"Forbidden");
    const {rows:[prior]} = await client.query(`SELECT payload_hash,outcome,code FROM review_requests
      WHERE school_id=$1 AND manager_id=$2 AND key_hash=$3`,who);
    if (prior) return prior.payload_hash===payload ? result(prior.code,prior.outcome) : result(409,"Key already used");

    const {rows:[c]} = await client.query("SELECT version,state FROM cases WHERE school_id=$1 AND id=$2 FOR UPDATE",[schoolId,caseId]);
    const {rows:[a]} = await client.query(`SELECT a.status,a.deadline_at,p.case_version,p.policy_version,p.evidence_revision,
      p.created_at,p.expires_at,p.course_id FROM approvals a JOIN proposals p ON p.school_id=a.school_id AND p.id=a.proposal_id
      WHERE a.school_id=$1 AND a.id=$2 AND p.case_id=$3 FOR UPDATE OF a`,[schoolId,id,caseId]);
    if (!a || !c) return result(404,"Unavailable");
    if (a.status!=="pending" || expectedVersion!==a.case_version) return result(409,"Review changed");
    const scope = {schoolId,caseId,expectedVersion:c.version};
    const row = await lock(client,scope);
    const current = c.version===a.case_version && c.state==="awaiting_approval";
    let status = "stale";
    let outcome = "Fresh review required";
    let handoff: {reason:string; team:"billing"|"support"} | undefined;
    if (current && row.lineId && a.course_id===lessonOne.courseId && getConfig().PAYMENTS_MODE==="fixture") {
      const sources = await lockSources(client,scope,row.lineId);
      const read = await reread(client,learner,caseId);
      const policy = await currentPolicy(client,schoolId);
      const previous = await client.query(`SELECT 1 FROM operations o JOIN cases c
        ON c.school_id=o.school_id AND c.id=o.case_id WHERE c.school_id=$1 AND c.trusted_order_line_id=$2
        AND o.status='succeeded'`,[schoolId,row.lineId]);
      const bound = await client.query(`SELECT 1 FROM scoped_grants p JOIN approvals a
        ON a.school_id=p.school_id AND a.proposal_id=p.id WHERE p.school_id=$1 AND a.id=$2
        AND a.deadline_at<=p.expires_at`,[schoolId,id]);
      const now = +getClock().now();
      const decision = evaluatePolicy({
        ...lessonOne, learnerId:row.learnerId, now, policy, restricted:sources.restricted,
        controls:{...fixtureControls, groupPaused:sources.paused}, previousGrant:!!previous.rowCount,
        firstWaitAt:null, probe:null, identity:learner?.accountId===row.learnerId?"verified":"missing",
        approval:{policyVersion:a.policy_version,revision:a.evidence_revision,expiresAt:+a.deadline_at},
        evidence:read.kind==="collected" ? {...read,evidenceId:id,revision:fingerprint([read.revision,sources.restricted])} : "unavailable",
      });
      if (decision.kind==="HOLD" || decision.kind==="BLOCK" || sources.op || sources.existing) {
        handoff = {reason:decision.reason,team:decision.team ?? "support"};
        outcome = handoff.team==="billing" ? "Billing review required" : "Support review required";
      } else if (bound.rowCount && now>=+a.created_at && (decision.reason==="APPROVED" ||
          (action==="DECLINE" && decision.kind==="REVIEW" && decision.reason!=="INVALID_APPROVAL"))) {
        status = action==="APPROVE" ? "approved" : "declined";
        outcome = status;
        if (status==="declined") handoff = {reason:"REVIEW_DECLINED",team:"support"};
      } else if (decision.kind==="REVIEW" && decision.reason!=="INVALID_APPROVAL" && bound.rowCount) {
        handoff = {reason:decision.reason,team:"support"};
        outcome = "Policy requires support";
      }
    }
    const at = getClock().now();
    const {rows:[record]} = await client.query(`UPDATE approvals a SET decided_at=$3,decided_by=$4,decision_reason=$5,
      status=CASE WHEN a.deadline_at>$3 AND p.wall_deadline>clock_timestamp() THEN $6 ELSE 'stale' END
      FROM proposals p WHERE a.school_id=$1 AND a.id=$2 AND p.school_id=a.school_id AND p.id=a.proposal_id
      AND a.status='pending' RETURNING a.status`,[schoolId,id,at,accountId,reason,status]);
    if (record.status!==status) {
      status="stale";
      outcome="Fresh review required";
      handoff=undefined;
    }
    await client.query(`INSERT INTO case_events(school_id,case_id,kind,occurred_at,details)
      VALUES ($1,$2,'review_decision',$3,$4)`,[schoolId,caseId,at,{approvalId:id,managerId:accountId,status,action,expectedVersion}]);
    if (current) {
      if (handoff) await save(client,scope,row,{type:"HANDOFF",...handoff},at);
      const queued = await client.query(`UPDATE tasks SET review_ref=$3,run_at=$4
        WHERE school_id=$1 AND case_id=$2 AND kind='workflow' AND completed_at IS NULL`,
      [schoolId,caseId,id,at]);
      if (!queued.rowCount) throw Error("Missing workflow task");
    }
    const code = status==="stale" ? 409 : 200;
    await client.query("INSERT INTO review_requests VALUES ($1,$2,$3,$4,$5,$6,$7)",[...who,id,payload,outcome,code]);
    return result(code,outcome);
  });
}
