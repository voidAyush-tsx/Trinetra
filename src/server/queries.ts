import "server-only";
import type { PoolClient } from "pg";
import { after, getClock, type Clock } from "./clock";

type Learner = { schoolId: string; learnerId: string };
type ScopedCase = { schoolId: string; caseId: string };

type Purchase = {
  order_id: string; order_ref: string; purchased_at: Date; cancelled_at: Date | null;
  line_id: string; line_ref: string; course_id: string; title: string; cohort: string;
  amount_paise: number; currency: string; term_start: Date; term_end: Date;
  payment_id: string | null; provider_account: string | null; provider_mode: string | null;
  provider_payment_ref: string | null; provider_order_ref: string | null;
  status: string | null; captured: boolean | null; captured_at: Date | null;
  paid_paise: number | null; payment_currency: string | null; amount_refunded: number | null;
  refund_pending: boolean | null; disputed: boolean | null; has_risk: boolean;
};

// Return every candidate, including failed attempts and lines with no payment.
// Never select an owner by price, provider label or report text.
export async function purchases(client: PoolClient, learner: Learner) {
  return (await client.query<Purchase>(`
    SELECT o.id AS order_id, o.ref AS order_ref, o.purchased_at, o.cancelled_at,
           l.id AS line_id, l.ref AS line_ref, l.course_id, c.title, l.cohort,
           l.amount_paise, l.currency, l.term_start, l.term_end,
           p.id AS payment_id, p.provider_account, p.provider_mode, p.provider_payment_ref,
           p.provider_order_ref, p.status, p.captured, p.captured_at, p.amount_paise AS paid_paise,
           p.currency AS payment_currency, p.amount_refunded, p.refund_pending, p.disputed,
           EXISTS (SELECT 1 FROM risk_flags r WHERE r.school_id = o.school_id
                   AND r.order_id = o.id AND r.cleared_at IS NULL) AS has_risk
    FROM orders o
    JOIN order_lines l ON l.school_id = o.school_id AND l.order_id = o.id AND l.learner_id = o.learner_id
    JOIN courses c ON c.school_id = l.school_id AND c.id = l.course_id
    LEFT JOIN payments p ON p.school_id = o.school_id AND p.order_id = o.id
    WHERE o.school_id = $1 AND o.learner_id = $2
    ORDER BY o.purchased_at, l.id, p.id`, [learner.schoolId, learner.learnerId])).rows;
}

export async function jobHistory(client: PoolClient, learner: Learner, lineId: string) {
  return (await client.query<{
    job_ref: string; course_id: string; order_id: string; payment_id: string | null;
    status: string; failure_code: string | null; ack_http_status: number | null; observed_at: Date;
  }>(`SELECT j.job_ref, j.course_id, j.order_id, w.payment_id, j.status, j.failure_code,
             w.ack_http_status, j.observed_at
      FROM job_history j
      JOIN order_lines l ON l.school_id = j.school_id AND l.id = j.order_line_id
      JOIN webhook_events w ON w.school_id = j.school_id AND w.id = j.webhook_id
      WHERE j.school_id = $1 AND l.learner_id = $2 AND j.order_line_id = $3
      ORDER BY j.observed_at, j.id`, [learner.schoolId, learner.learnerId, lineId])).rows;
}

export async function currentPolicy(client: PoolClient, schoolId: string, clock: Clock = getClock()) {
  return (await client.query<{
    version: number; max_grants: number; requires_confirmed_job_failure: boolean;
  }>(`SELECT version, max_grants, requires_confirmed_job_failure FROM policies
      WHERE school_id = $1 AND effective_at <= $2 ORDER BY version DESC LIMIT 1`,
    [schoolId, clock.now()])).rows[0] ?? null;
}

// Return independent source facts. No access decision or lesson verification here.
export async function lessonFacts(client: PoolClient, learner: Learner, lessonId: string, clock: Clock = getClock()) {
  return (await client.query<{
    title: string; course_id: string; published: boolean; is_preview: boolean; release_at: Date;
    prerequisite_id: string | null; enrolled: boolean; denied: boolean;
  }>(`SELECT l.title, l.course_id, l.published, l.is_preview, l.release_at, l.prerequisite_id,
        EXISTS (SELECT 1 FROM enrolments e WHERE e.school_id = l.school_id AND e.learner_id = a.id
                AND e.course_id = l.course_id AND e.active AND e.term_start <= $4 AND $4 < e.term_end) AS enrolled,
        EXISTS (SELECT 1 FROM permission_overrides p WHERE p.school_id = l.school_id
                AND p.learner_id = a.id AND p.lesson_id = l.id) AS denied
      FROM lessons l JOIN accounts a ON a.school_id = l.school_id AND a.id = $2 AND a.role = 'learner'
      WHERE l.school_id = $1 AND l.id = $3`,
    [learner.schoolId, learner.learnerId, lessonId, clock.now()])).rows[0] ?? null;
}

export async function sessionAccount(client: PoolClient, schoolId: string, tokenHash: string) {
  return (await client.query<{ session_id: string; school_id: string; account_id: string; ref: string; role: "learner" | "operator" | "manager" }>(`
    SELECT s.id AS session_id, s.school_id, s.account_id, a.ref, a.role FROM sessions s
    JOIN accounts a ON a.school_id = s.school_id AND a.id = s.account_id
    WHERE s.school_id = $1 AND s.token_hash = $2 AND s.revoked_at IS NULL
      AND s.expires_at > clock_timestamp()`, [schoolId, tokenHash])).rows[0] ?? null;
}

export async function caseEvents(client: PoolClient, scope: ScopedCase) {
  return (await client.query<{ sequence: number; kind: string; occurred_at: Date }>(
    "SELECT sequence, kind, occurred_at FROM case_events WHERE school_id = $1 AND case_id = $2 ORDER BY sequence",
    [scope.schoolId, scope.caseId])).rows;
}

type Observation = {
  source: string; ref: string; revision: string;
  value: Record<string, string | boolean | number | null>;
};

export async function recordEvidence(client: PoolClient, scope: ScopedCase, fact: Observation, clock: Clock = getClock()) {
  await client.query(`INSERT INTO evidence(school_id, case_id, source, ref, source_revision, value, observed_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [scope.schoolId, scope.caseId, fact.source, fact.ref, fact.revision, fact.value, clock.now()]);
}

export async function scheduleTask(client: PoolClient, scope: ScopedCase, kind: string, delayMs: number, clock: Clock = getClock()) {
  await client.query(`INSERT INTO tasks(school_id, case_id, kind, run_at) VALUES ($1,$2,$3,$4)`,
    [scope.schoolId, scope.caseId, kind, after(clock, delayMs)]);
}

export async function pendingApproval(client: PoolClient, schoolId: string, proposalId: string, ttlMs: number, clock: Clock = getClock()) {
  await client.query(`INSERT INTO approvals(school_id, proposal_id, deadline_at) VALUES ($1,$2,$3)`,
    [schoolId, proposalId, after(clock, ttlMs)]);
}

type Counts = {
  accounts: number; orders: number; lines: number; payments: number; enrolments: number;
  webhooks: number; jobs: number; cases: number; triggers: number; events: number; duplicates: number;
};

export async function schoolCounts(client: PoolClient, schoolId: string) {
  return (await client.query<Counts>(`SELECT
    (SELECT count(*)::int FROM accounts WHERE school_id = $1) AS accounts,
    (SELECT count(*)::int FROM orders WHERE school_id = $1) AS orders,
    (SELECT count(*)::int FROM order_lines WHERE school_id = $1) AS lines,
    (SELECT count(*)::int FROM payments WHERE school_id = $1) AS payments,
    (SELECT count(*)::int FROM enrolments WHERE school_id = $1) AS enrolments,
    (SELECT count(*)::int FROM webhook_events WHERE school_id = $1) AS webhooks,
    (SELECT count(*)::int FROM job_history WHERE school_id = $1) AS jobs,
    (SELECT count(*)::int FROM cases WHERE school_id = $1) AS cases,
    (SELECT count(*)::int FROM case_triggers WHERE school_id = $1) AS triggers,
    (SELECT count(*)::int FROM case_events WHERE school_id = $1) AS events,
    (SELECT count(*)::int FROM (
      SELECT ref FROM order_lines WHERE school_id = $1 GROUP BY ref HAVING count(*) > 1
      UNION ALL SELECT provider_payment_ref FROM payments WHERE school_id = $1
        GROUP BY provider_account, provider_mode, provider_payment_ref HAVING count(*) > 1
      UNION ALL SELECT provider_event_ref FROM webhook_events WHERE school_id = $1
        GROUP BY provider_account, provider_mode, provider_event_ref HAVING count(*) > 1
      UNION ALL SELECT order_line_id::text FROM enrolments WHERE school_id = $1
        GROUP BY order_line_id, term_start, term_end HAVING count(*) > 1
    ) AS duplicate_groups) AS duplicates`, [schoolId])).rows[0];
}
