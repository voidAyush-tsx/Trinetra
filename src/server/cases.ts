import {getConfig} from "./config";
import "server-only";
import { checkVersion, advanced } from "./lease";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { defaults, evaluatePolicy, type Controls, type PolicyInput } from "../domain/policy";
import { transition, type CaseState, type Change } from "../domain/transitions";
import { fingerprint } from "./adapters/shared";
import { getClock } from "./clock";
import { transaction } from "./db";
import { investigateTicket } from "./agent-controller";
import { lessonOne, probeLesson } from "./lesson";
import { currentPolicy } from "./queries";
import type { Session } from "./sessions";

export type Scope = { schoolId: string; caseId: string; expectedVersion: number };
type Row = CaseState & {
  learnerId: string; lineId: string | null; firstWaitAt: Date | null; paused: boolean; updatedAt: Date;
};

export async function lock(client: PoolClient, scope: Scope) {
  const { rows: [row] } = await client.query<Row>(`
    SELECT upper(c.state) AS state,c.version,c.learner_id AS "learnerId",c.updated_at AS "updatedAt",
           c.trusted_order_line_id AS "lineId",c.first_wait_at AS "firstWaitAt",
           c.unknown_retry_used AS "retryUsed",(i.id IS NOT NULL OR paused_group(c.school_id,c.trusted_order_line_id)) AS paused
    FROM cases c JOIN accounts a ON a.school_id=c.school_id AND a.id=c.owner_id
    LEFT JOIN incidents i ON i.school_id=c.school_id AND i.id=c.incident_id AND i.closed_at IS NULL
    WHERE c.school_id=$1 AND c.id=$2 AND a.role IN ('manager','operator')
    FOR UPDATE OF c`, [scope.schoolId, scope.caseId]);
  checkVersion(scope);
  if (!row || row.version !== scope.expectedVersion) throw Error("Case version conflict");
  return row;
}

// Private to the controller. A decision and its evidence, version, event and
// delayed recheck commit together. Never accept a serialized decision from a caller.
export async function save(client: PoolClient, scope: Scope, current: CaseState, change: Change, at: Date,
  lineId: string | null = null, agents?: Awaited<ReturnType<typeof investigateTicket>>["agents"]) {
  const next = transition(current, current.version, change);
  const decision = change.type === "DECIDED" ? change.decision : null;
  if (next.state === "HANDOFF" && (current.state==="READY" || current.state==="AWAITING_APPROVAL")) {
    await invalidateReview(client,scope,current.state==="READY"?current.version-2:current.version);
  }
  const team = next.state === "HANDOFF" ? (change.type === "HANDOFF" ? change.team : decision?.team) ?? "support" : null;
  const keys = [scope.schoolId, scope.caseId];
  const updated = await client.query(`UPDATE cases SET state=$4,version=version+1,updated_at=$5::timestamptz,
    closed_at=CASE WHEN $4='closed' THEN $5::timestamptz ELSE NULL END, reason=$6,unknown_retry_used=$7,
    first_wait_at=CASE WHEN $4='investigating' THEN first_wait_at
      WHEN $6='PAYMENT_PENDING' THEN coalesce(first_wait_at,$5::timestamptz) ELSE NULL END,
    trusted_order_line_id=coalesce(trusted_order_line_id,$8::uuid),
    matched_at=CASE WHEN $8::uuid IS NULL THEN matched_at ELSE coalesce(matched_at,$5::timestamptz) END,
    handoff_team=$9 WHERE school_id=$1 AND id=$2 AND version=$3
    AND ($8::uuid IS NULL OR trusted_order_line_id IS NULL OR trusted_order_line_id=$8)`,
  [...keys, current.version, next.state.toLowerCase(), at, decision?.reason ?? (change.type === "HANDOFF" && change.reason || change.type), next.retryUsed, lineId, team]);
  if (updated.rowCount !== 1) throw Error("Case version conflict");
  await client.query(`INSERT INTO case_events(school_id,case_id,case_version,kind,occurred_at,details)
    VALUES ($1,$2,$3,$4,$5,$6)`, [...keys, next.version, change.type.toLowerCase(), at,
    { from: current.state, to: next.state, ...change, agents }]);
  if (next.state === "REOPENED") {
    // Both inbox and HTTP replies start a fresh run. Fence a worker that
    // closed the previous one but has not yet released its task.
    await client.query(`UPDATE tasks SET completed_at=$3 WHERE school_id=$1 AND case_id=$2
      AND kind='workflow' AND completed_at IS NULL`,[...keys,at]);
    await client.query("INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'workflow',$3)",[...keys,at]);
  }
  if (current.state === "WAITING_PAYMENT") {
    await client.query(`UPDATE tasks SET completed_at=$3 WHERE school_id=$1 AND case_id=$2
      AND kind='policy_recheck' AND completed_at IS NULL`, [...keys, at]);
  }
  if (decision?.nextCheckAt !== undefined) {
    await client.query(`INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'policy_recheck',$3)`,
      [...keys, new Date(decision.nextCheckAt)]);
  }
  advanced(next.version);
  return next;
}

export async function invalidateReview(client: PoolClient, scope: Scope, version: number) {
  await client.query(`UPDATE approvals a SET status='stale' FROM proposals p
    WHERE p.school_id=$1 AND p.case_id=$2 AND p.case_version=$3
      AND a.school_id=p.school_id AND a.proposal_id=p.id AND a.status IN ('pending','approved')
      AND a.consumed_at IS NULL`, [scope.schoolId,scope.caseId,version]);
}

async function approvalFor(client: PoolClient, scope: Scope, at: Date) {
  const { rows } = await client.query<{
    version: number; revision: string; expires: Date; valid: boolean;
  }>(`SELECT p.policy_version AS version,p.evidence_revision AS revision,a.deadline_at AS expires,
      (p.action='grant' AND p.case_version=$3 AND a.status='approved' AND a.consumed_at IS NULL AND m.role='manager'
       AND a.decided_at >= p.created_at AND a.decided_at <= $4 AND a.decided_at < a.deadline_at AND a.deadline_at<=p.expires_at) AS valid
    FROM scoped_grants p LEFT JOIN approvals a ON a.school_id=p.school_id AND a.proposal_id=p.id
    LEFT JOIN accounts m ON m.school_id=a.school_id AND m.id=a.decided_by
    WHERE p.school_id=$1 AND p.case_id=$2 AND p.case_version=$3`,
  [scope.schoolId, scope.caseId, scope.expectedVersion, at]);
  // Missing, competing, stale or unbound proposals must not fall back to auto.
  if (rows.length !== 1 || !rows[0].valid) return { policyVersion: 0, revision: "", expiresAt: 0 };
  return { policyVersion: rows[0].version, revision: rows[0].revision, expiresAt: +rows[0].expires };
}

const offline: Controls = { ...defaults, idempotentAdapter: false, verifierAvailable: true,
  killSwitch: false, groupPaused: false };

// Scope and capabilities come from the server controller. Only the owned
// selection hint can come from the learner. Read outside the case lock to avoid
// holding a pooled connection while waiting for independent sources.
export async function decideCase(scope: Scope, session: Session | null,
  selection: { courseHint?: string; choice?: string } = {}, controls: Controls = offline, prepared?: Awaited<ReturnType<typeof investigateTicket>>) {
  const { read, agents } = prepared ?? await investigateTicket(session?.schoolId === scope.schoolId ? session : null,
    { ...selection, caseId: scope.caseId }, controls.freshnessMs);
  let probe: PolicyInput["probe"] = null;
  if (session && read.kind === "collected" && read.value.enrolment === "active" && controls.verifierAvailable) {
    const check = await probeLesson(session, lessonOne).catch(() => null);
    if (check) probe = { ...check, checkedAt: +check.checkedAt };
  }

  return transaction(async client => {
    const row = await lock(client, scope);
    const keys = [scope.schoolId, scope.caseId];
    const mismatch = session && (session.schoolId !== scope.schoolId || session.accountId !== row.learnerId);
    const active = session && !mismatch && session.role === "learner" && read.kind !== "sign_in" &&
      (await client.query(`SELECT 1 FROM sessions WHERE school_id=$1 AND account_id=$2 AND id=$3
        AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE`,
      [scope.schoolId, row.learnerId, session.sessionId])).rowCount === 1;
    const policy = await currentPolicy(client, scope.schoolId);
    const approval = row.state === "AWAITING_APPROVAL" ? await approvalFor(client, scope, getClock().now()) : null;
    let evidence: PolicyInput["evidence"] = read.kind === "select_order" ? "ambiguous" :
      read.kind === "unsupported" ? "unsupported" : "unavailable";
    let restricted = false;
    let previousGrant = false;
    let lineId: string | null = null;
    if (active && read.kind === "collected") {
      const { line, facts, orderCheckedAt } = read;
      const { rows: [match] } = await client.query<{ restricted: boolean; granted: boolean }>(`
        SELECT c.requires_review OR l.requires_review AS restricted, EXISTS (
          SELECT 1 FROM cases k JOIN operations o ON o.school_id=k.school_id AND o.case_id=k.id
          WHERE k.school_id=l.school_id AND k.trusted_order_line_id=l.id AND o.status='succeeded'
        ) AS granted FROM order_lines l JOIN courses c ON c.school_id=l.school_id AND c.id=l.course_id
        WHERE l.school_id=$1 AND l.id=$2 AND l.learner_id=$3 AND l.course_id=$4 AND l.order_id=$5
        FOR SHARE OF l,c`, [scope.schoolId, line.lineId, row.learnerId, lessonOne.courseId, line.orderId]);
      if (!match || (row.lineId && row.lineId !== line.lineId)) throw Error("Case version conflict");
      lineId = line.lineId;
      restricted = match.restricted;
      previousGrant = match.granted;
      const revision = fingerprint([read.revision, restricted]);
      const evidenceId = randomUUID();
      await client.query(`INSERT INTO evidence(school_id,case_id,id,source,ref,observed_at,source_revision,value)
        VALUES ($1,$2,$3,'investigation',$4,$5,$6,$7)`,
      [...keys, evidenceId, read.value.line, read.observedAt, revision, read.value]);
      evidence = { line, facts, orderCheckedAt, revision, evidenceId };
    }
    const at = getClock().now();
    const decision = evaluatePolicy({
      ...lessonOne, schoolId: scope.schoolId, learnerId: row.learnerId, now: +at, policy, approval,
      controls: { ...controls, killSwitch: controls.killSwitch || getConfig().REPAIRS_PAUSED, groupPaused: row.paused || controls.groupPaused },
      restricted, previousGrant, probe, firstWaitAt: row.firstWaitAt?.getTime() ?? null,
      identity: mismatch ? "mismatch" : active ? "verified" : "missing", evidence,
    });
    // A missing effective policy can stop evaluation before the evidence is cited.
    // Keep the scoped source errors available to staff on that hold.
    if (decision.kind==="HOLD" && typeof evidence==="object" && !decision.evidenceRefs.length)
      decision.evidenceRefs.push(evidence.evidenceId);
    // A changed restriction between READY and the final write must not
    // downgrade an invalidated review to an unattended repair on replay.
    if (decision.reason === "JOB_FAILED" && (await client.query(`SELECT 1 FROM proposals p
      JOIN approvals a ON a.school_id=p.school_id AND a.proposal_id=p.id
      WHERE p.school_id=$1 AND p.case_id=$2 AND a.status IN ('stale','declined') LIMIT 1`,keys)).rowCount) {
      decision.kind = "REVIEW";
      decision.reason = "INVALID_APPROVAL";
      decision.ruleIds.push("INVALID_APPROVAL");
    }
    // Advisory outputs can only restrict a deterministic grant. Preserve
    // financial holds, identity blocks and fresh, scoped human approvals.
    if (agents.review && decision.reason !== "APPROVED" &&
        (decision.kind === "ALLOW" || (agents.audit.some(a => a.issue === "MISMATCH") &&
          (decision.kind === "WAIT" || decision.kind === "EXPLAIN")))) {
      delete decision.nextCheckAt;
      delete decision.explanation;
      decision.kind = "REVIEW";
      decision.reason = "AGENT_REVIEW";
      decision.ruleIds.push("AGENT_REVIEW");
    }
    if (approval && decision.reason !== "APPROVED") {
      await invalidateReview(client,scope,scope.expectedVersion);
    }
    let state: CaseState = row;
    if (state.state === "OPEN" || state.state === "NEEDS_IDENTITY") {
      if (active && decision.kind !== "CLARIFY") state = await save(client, scope, state, { type: "IDENTIFIED" }, at);
      else if (state.state === "NEEDS_IDENTITY") return { state: state.state, version: state.version, decision, agents };
    }
    if (state.state !== "OPEN" && state.state !== "INVESTIGATING") {
      state = await save(client, scope, state, { type: "INVESTIGATING" }, at);
    }
    const next = await save(client, scope, state, { type: "DECIDED", decision }, at, lineId, agents);
    return { state: next.state, version: next.version, decision, agents };
  });
}

const actions = z.enum(["EXECUTING", "OUTCOME_UNKNOWN", "VERIFYING", "RETRY", "NOTICE_PENDING",
  "CLOSED", "REOPENED", "HANDOFF"]);
type Action = z.infer<typeof actions>;

// Later services supply the records. This reader cannot create an operation,
// a successful probe, a delivery receipt or a conclusive absence finding.
export async function lifecycleChange(client: PoolClient, scope: Scope, row: Row, action: Action, at: Date): Promise<Change> {
  if (action === "RETRY") {
    const { rows } = await client.query(`SELECT e.id FROM evidence e
      JOIN operations o ON o.school_id=e.school_id AND o.case_id=e.case_id AND o.id::text=e.value->>'operationId'
      WHERE e.school_id=$1 AND e.case_id=$2 AND e.source='operation_absence'
        AND o.status='absent' AND e.observed_at BETWEEN $3 AND $4 AND e.observed_at>=o.created_at
        AND NOT EXISTS (SELECT 1 FROM operations other WHERE other.school_id=o.school_id
          AND other.case_id=o.case_id AND other.status<>'absent')
        AND e.value @> '{"absenceConfirmed":true,"safeToRetry":true}'
        AND e.value->>'caseVersion'=$5`, [scope.schoolId, scope.caseId, row.updatedAt, at, String(row.version)]);
    if (rows.length !== 1) throw Error("Missing absence proof");
    return { type: action, evidenceId: rows[0].id, absenceConfirmed: true, safeToRetry: true };
  }
  if (action !== "NOTICE_PENDING" && action !== "CLOSED") return { type: action };
  const { rows } = await client.query(`
    SELECT o.id AS operation,e.id AS proof,m.receipt_ref AS receipt FROM operations o
    JOIN evidence e ON e.school_id=o.school_id AND e.case_id=o.case_id AND e.source='lesson_probe'
      AND e.value->>'operationId'=o.id::text AND e.observed_at BETWEEN o.completed_at AND $3
      AND e.value @> '{"reason":"ALLOWED","preview":false}' AND e.value->>'learnerId'=$4
      AND e.value->>'resourceId'=$5
    LEFT JOIN inbox_messages m ON m.school_id=o.school_id AND m.case_id=o.case_id
      AND m.learner_id::text=$4 AND m.purpose='repair' AND m.delivered_at BETWEEN e.observed_at AND $3
      AND m.created_at BETWEEN greatest(e.observed_at,$9::timestamptz) AND m.delivered_at
    WHERE o.school_id=$1 AND o.case_id=$2 AND o.status='succeeded' AND o.completed_at >= o.created_at
      AND e.value->>'caseVersion'=$6 AND (($7::boolean AND e.observed_at >= $9) OR EXISTS (
        SELECT 1 FROM case_events v WHERE v.school_id=e.school_id AND v.case_id=e.case_id
        AND v.case_version=$8 AND v.kind='notice_pending'
        AND v.details->'verification'->>'evidenceId'=e.id::text))`,
  [scope.schoolId, scope.caseId, at, row.learnerId, lessonOne.lessonId,
    String(action === "CLOSED" ? row.version - 1 : row.version), action === "NOTICE_PENDING", row.version, row.updatedAt]);
  if (scope.schoolId !== lessonOne.schoolId || !row.lineId || rows.length !== 1)
    throw Error("Missing repair verification");
  const verification = { operationId: rows[0].operation, evidenceId: rows[0].proof, lessonAllowed: true };
  return action === "NOTICE_PENDING" ? { type: action, verification } :
    { type: action, receipt: { ...verification, delivered: !!rows[0].receipt, receiptRef: rows[0].receipt } };
}

export function advanceCase(scope: Scope, action: Action) {
  return transaction(async client => {
    const row = await lock(client, scope);
    const at = getClock().now();
    // Real repairs close only inside the fresh delivery transaction.
    if (action === "CLOSED" && (await client.query(
      "SELECT 1 FROM operations WHERE school_id=$1 AND case_id=$2 AND enrolment_id IS NOT NULL",
      [scope.schoolId, scope.caseId])).rowCount) throw Error("Delivery transaction required");
    const change = await lifecycleChange(client, scope, row, actions.parse(action), at);
    return save(client, scope, row, change, at);
  });
}
