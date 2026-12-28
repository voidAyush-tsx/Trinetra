import {begin,measured} from "@/server/telemetry";
import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { defaults, evaluatePolicy } from "../domain/policy";
import { fingerprint, withFixtureReads } from "./adapters/shared";
import { decideCase, invalidateReview, lock, save, type Scope } from "./cases";
import { getClock } from "./clock";
import { getConfig } from "./config";
import { query, transaction } from "./db";
import { readInvestigation } from "./investigate";
import {transport} from "./demo-faults";
import { lessonOne } from "./lesson";
import { currentPolicy } from "./queries";
import type { Session } from "./sessions";

const command = z.strictObject({ caseId: z.uuid(), expectedVersion: z.int().positive(), proposalRef: z.uuid().optional() });
type Command = z.infer<typeof command>;
export const fixtureControls = Object.freeze({ ...defaults, verifierAvailable: true,
  idempotentAdapter: true, killSwitch: false, groupPaused: false });

export async function subjectFor(caseId: string) {
  const result = await query<Session>(`SELECT c.school_id AS "schoolId",a.id AS "accountId",
    a.ref AS label,a.role,s.id AS "sessionId" FROM cases c
    JOIN accounts a ON a.school_id=c.school_id AND a.id=c.learner_id AND a.role='learner'
    JOIN sessions s ON s.school_id=a.school_id AND s.account_id=a.id
    WHERE c.school_id=$1 AND c.id=$2 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    ORDER BY s.created_at DESC,s.id LIMIT 1`, [lessonOne.schoolId,caseId]);
  return result.rows[0] ?? null;
}

// Lock order is case, original line, fixture sources. SHARE also protects
// negative reads (no new risk flag, override or competing capture). Local only.
export async function lockSources(client: PoolClient, scope: Scope, lineId: string | null) {
  await client.query("SET LOCAL statement_timeout='1800ms'");
  const { rows: [line] } = await client.query(`SELECT id,learner_id,course_id,term_start,term_end,requires_review
    FROM order_lines WHERE school_id=$1 AND id=$2 FOR UPDATE`, [scope.schoolId,lineId]);
  if (!line || line.course_id !== lessonOne.courseId) throw Error("Unbound repair");
  await client.query(`LOCK TABLE schools,orders,order_lines,payments,risk_flags,courses,lessons,
    permission_overrides,policies,incidents,job_history,webhook_events,proposals,accounts IN SHARE MODE`);
  const key = fingerprint([scope.schoolId,"fixture",line.id,line.learner_id,line.course_id,
    line.term_start,line.term_end,"GRANT"]);
  const { rows: [existing] } = await client.query(`SELECT id,active FROM enrolments
    WHERE school_id=$1 AND order_line_id=$2 FOR UPDATE`, [scope.schoolId,lineId]);
  const { rows: [op] } = await client.query(`SELECT id,case_id,enrolment_id,ready_version,proposal_id,payment_id,status
    FROM operations WHERE school_id=$1 AND operation_key=$2 FOR UPDATE`, [scope.schoolId,key]);
  const { rows: [settings] } = await client.query(`SELECT s.repair_paused OR (i.id IS NOT NULL OR paused_group(c.school_id,c.trusted_order_line_id)) AS paused,
    co.requires_review AS restricted FROM schools s JOIN courses co ON co.school_id=s.id AND co.id=$3
    JOIN cases c ON c.school_id=s.id AND c.id=$2
    LEFT JOIN incidents i ON i.school_id=c.school_id AND i.id=c.incident_id AND i.closed_at IS NULL
    WHERE s.id=$1`, [scope.schoolId,scope.caseId,line.course_id]);
  return { key, existing, op, paused: getConfig().REPAIRS_PAUSED || (settings.paused as boolean), restricted: (settings.restricted || line.requires_review) as boolean };
}

export function reread(client: PoolClient, session: Session | null, caseId: string) {
  return withFixtureReads(client, () => readInvestigation(session, { caseId }, defaults.freshnessMs));
}

export class TransportTimeout extends Error {}
function timeout(error: unknown) {
  return error instanceof TransportTimeout || (error instanceof Error && "code" in error &&
    (error.code === "ETIMEDOUT" || error.code === "57014"));
}

type Result = { kind: "committed"; operationRef: string } | { kind: "pre_existing" | "reinvestigate" | "handoff" };

export async function repair(input: Command, afterCommit?: () => void): Promise<Result> {
  const parsed=command.parse(input);
  return measured("grant",parsed.caseId,()=>execute(parsed,afterCommit),result=>result.kind);
}

async function execute({caseId,expectedVersion,proposalRef}:Command,afterCommit?:()=>void):Promise<Result> {
  const scope = { schoolId: lessonOne.schoolId, caseId, expectedVersion };
  const keys = [scope.schoolId,caseId];
  if (getConfig().PAYMENTS_MODE !== "fixture") {
    // A READY task may predate the switch to the read-only gateway.
    return transaction(async client=>{
      const row=await lock(client,scope);
      if(row.state!=="READY") throw Error("Case version conflict");
      await save(client,scope,row,{type:"HANDOFF",team:"billing",reason:"RISK_UNAVAILABLE"},getClock().now());
      return {kind:"handoff"};
    });
  }
  const session = await subjectFor(caseId);
  let lost=false;
  async function attempt(pass: "initial" | "retry" | "reconcile"): Promise<Result> {
    const fresh = await readInvestigation(session, { caseId }, defaults.freshnessMs);
    return transaction(async client => {
      const version = await client.query("SELECT version FROM cases WHERE school_id=$1 AND id=$2 FOR UPDATE", keys);
      const row = await lock(client, { ...scope, expectedVersion: version.rows[0]?.version });
      const { key, op, existing, paused, restricted } = await lockSources(client, scope, row.lineId);
      if (op && op.case_id === caseId && op.ready_version === expectedVersion &&
          op.proposal_id === (proposalRef ?? null) && op.status === "succeeded" && existing?.id === op.enrolment_id) {
        begin(pass==="initial"?"duplicate":"recovery",caseId)();
        if (lost && pass !== "initial") {
          await client.query(`INSERT INTO case_events(school_id,case_id,kind,occurred_at,details)
            VALUES ($1,$2,'response_recovered',$3,$4)`, [...keys,getClock().now(),{operationId:op.id}]);
        }
        return { kind: "committed", operationRef: op.id };
      }
      if (row.state !== "READY" || row.version !== expectedVersion) throw Error("Case version conflict");
      const at = getClock().now();
      if (op || paused || !session || pass === "reconcile" || (pass === "retry" && row.retryUsed)) {
        await save(client, scope, row, { type: "HANDOFF", reason: paused ? "PAUSED" : "UNSAFE_REPAIR" }, at);
        return { kind: "handoff" };
      }
      const read = await reread(client, session, caseId);
      const { rows: [prior] } = await client.query(`SELECT e.id,e.source_revision,v.details->'decision' AS decision
        FROM case_events v JOIN evidence e ON e.school_id=v.school_id AND e.case_id=v.case_id
          AND e.id::text=v.details->'decision'->'evidenceRefs'->>0
        WHERE v.school_id=$1 AND v.case_id=$2 AND v.case_version=$3 AND v.kind='decided'`,
      [...keys,expectedVersion]);
      const policy = await currentPolicy(client, scope.schoolId);
      const approved = prior?.decision.reason === "APPROVED";
      const approval = approved && proposalRef ? (await client.query(`
        SELECT a.id,p.policy_version AS "policyVersion",p.evidence_revision AS revision,a.deadline_at
        FROM approvals a JOIN scoped_grants p ON p.school_id=a.school_id AND p.id=a.proposal_id
        JOIN accounts m ON m.school_id=a.school_id AND m.id=a.decided_by AND m.role='manager'
        WHERE p.school_id=$1 AND p.case_id=$2 AND p.id=$3 AND p.case_version=$4 AND p.action='grant'
          AND a.status='approved' AND a.consumed_at IS NULL AND a.decided_at BETWEEN p.created_at AND $5
          AND a.deadline_at<=p.expires_at AND a.decided_at<a.deadline_at FOR UPDATE OF a`, [...keys,proposalRef,expectedVersion-2,at])).rows : [];
      const auth = approval.length === 1 ? approval[0] : null;
      const revision = read.kind === "collected" ? fingerprint([read.revision,restricted]) : "";
      const previousGrant = (await client.query(`SELECT 1 FROM operations o JOIN cases c
        ON c.school_id=o.school_id AND c.id=o.case_id WHERE c.school_id=$1 AND c.trusted_order_line_id=$2
        AND o.status='succeeded'`, [scope.schoolId,row.lineId])).rowCount !== 0;
      const decision = read.kind === "collected" && prior && evaluatePolicy({
        ...lessonOne, now: +getClock().now(), identity: "verified", learnerId: row.learnerId,
        restricted, previousGrant, controls: fixtureControls, firstWaitAt: null, probe: null, policy,
        approval: auth && { ...auth, expiresAt: +auth.deadline_at },
        evidence: { ...read, revision, evidenceId: prior.id },
      });
      if (existing || read.kind !== "collected" || fresh.kind !== "collected" || read.revision !== fresh.revision ||
          read.line.lineId !== row.lineId || prior?.decision.kind !== "ALLOW" || prior.source_revision !== revision ||
          policy?.version !== prior.decision.policyVersion || approved !== !!auth || !!proposalRef !== approved ||
          decision?.kind !== "ALLOW" || decision.reason !== prior.decision.reason) {
        if (approved) await invalidateReview(client,scope,expectedVersion-2);
        await save(client, scope, row, { type: "INVESTIGATING" }, at);
        return { kind: existing ? "pre_existing" : "reinvestigate" };
      }
      const detail = read.facts.details[0];
      if (detail.kind !== "known") throw Error("Missing payment");
      const executing = await save(client, scope, { ...row, retryUsed: row.retryUsed || pass === "retry" },
        { type: "EXECUTING" }, at);
      const grant = await client.query(`INSERT INTO enrolments(school_id,order_line_id,learner_id,course_id,
        cohort,term_start,term_end,granted_at)
        SELECT school_id,id,learner_id,course_id,cohort,term_start,term_end,$3 FROM order_lines
        WHERE school_id=$1 AND id=$2 AND learner_id=$4 AND term_start<=$3 AND $3<term_end
        ON CONFLICT DO NOTHING RETURNING id`, [scope.schoolId,row.lineId,at,row.learnerId]);
      if (!grant.rowCount) throw Error("Entitlement changed");
      const simulation=await transport(client,scope.schoolId,row.learnerId);
      lost=simulation==="LOST_RESPONSE";
      if(simulation==="BLOCK_LESSON") await client.query(`INSERT INTO permission_overrides
        (school_id,learner_id,lesson_id,reason) VALUES ($1,$2,$3,'cohort_denial') ON CONFLICT DO NOTHING`,
        [scope.schoolId,row.learnerId,lessonOne.lessonId]);
      const created = await client.query(`INSERT INTO operations(school_id,case_id,operation_key,status,created_at,
        completed_at,ready_version,proposal_id,enrolment_id,payment_id)
        VALUES ($1,$2,$3,'succeeded',$4,$4,$5,$6,$7,$8)
        ON CONFLICT DO NOTHING RETURNING id`, [...keys,key,at,expectedVersion,proposalRef,grant.rows[0].id,detail.value.id]);
      if (!created.rowCount) throw Error("Operation conflict");
      if (auth) {
        const consumed = await client.query(`UPDATE approvals a SET consumed_at=$3 FROM scoped_grants p
          WHERE a.school_id=$1 AND a.id=$2 AND a.consumed_at IS NULL AND a.status='approved'
          AND a.deadline_at>$3 AND p.school_id=a.school_id AND p.id=a.proposal_id`,
        [scope.schoolId,auth.id,getClock().now()]);
        if (consumed.rowCount!==1) throw Error("Approval expired");
      }
      await save(client, scope, executing, { type: "VERIFYING" }, at);
      await client.query("INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'verify_access',$3)", [...keys,at]);
      return { kind: "committed", operationRef: created.rows[0].id };
    });
  }
  let result: Result;
  try {
    result = await attempt("initial");
    if (result.kind === "committed") {
      afterCommit?.();
      if(lost) throw new TransportTimeout();
    }
  } catch (error) {
    if (!timeout(error)) throw error;
    // A new transaction waits for the same locks. Only a conclusively absent
    // local operation AND enrolment can reach the insert again.
    try {
      result = await attempt("retry");
    } catch (second) {
      if (!timeout(second)) throw second;
      result = await attempt("reconcile");
    }
  }
  if (result.kind === "reinvestigate" || result.kind === "pre_existing") {
    await decideCase({ ...scope, expectedVersion: expectedVersion + 1 }, session, {}, fixtureControls);
  }
  return result;
}
