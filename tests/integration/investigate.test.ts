import { loadEnvConfig } from "@next/env";
import { randomUUID } from "node:crypto";
import { escapeIdentifier } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getConfig } from "../../src/server/config";
import { fixtureClock } from "../../src/server/clock";
import { closePool, query, transaction } from "../../src/server/db";
import { migrate } from "../../src/server/migrations";
import { schoolFixture, seedFixtures } from "../../src/server/fixtures";
import { accounts, resolveSession, rotateSession, type Session } from "../../src/server/sessions";
import { investigate } from "../../src/server/investigate";
import { listOwnedOrderLines, readEnrolment } from "../../src/server/adapters/school";
import { fetchPayment, listPaymentsForOrder } from "../../src/server/adapters/payments";
import * as payments from "../../src/server/adapters/payments";
import * as risk from "../../src/server/adapters/risk";
import type { Reason } from "../../src/domain/evidence";

loadEnvConfig(process.cwd());
Object.assign(process.env, { APP_ENV: "test", CLOCK_MODE: "fixture", MODEL_MODE: "fixture", PAYMENTS_MODE: "fixture" });
const a = schoolFixture("A");
const b = schoolFixture("B");
const scope = [a.schoolId, a.primary.paymentId];
const input = { caseId: a.caseId, courseHint: a.courseId };
let schema: string | undefined;
let learner: Session;

async function login(index: number) {
  const token = await rotateSession(undefined, accounts[index]);
  const session = await resolveSession(token ?? undefined);
  if (!session) throw Error("Missing test account");
  return session;
}

// The five parallel reads use distinct pooled connections. Every connection
// in this Vitest process must see only the new schema, including timeout tests.
beforeEach(async () => {
  const name = "evidence_" + randomUUID().replaceAll("-", "");
  process.env.PGOPTIONS = "-c search_path=" + name;
  expect((await query("SELECT current_database() AS db")).rows[0].db)
    .toBe(new URL(getConfig().TEST_DATABASE_URL).pathname.slice(1));
  await query(`CREATE SCHEMA ${escapeIdentifier(name)}`);
  schema = name;
  expect((await query("SELECT current_schema() AS name")).rows[0].name).toBe(name);
  await migrate();
  await transaction(seedFixtures);
  learner = await login(0);
});

afterEach(async () => {
  vi.restoreAllMocks();
  try {
    if (schema) await query(`DROP SCHEMA ${escapeIdentifier(schema)} CASCADE`);
  } finally {
    schema = undefined;
    await closePool();
  }
});

async function run(reason: Reason) {
  const outcome = await investigate(learner, input);
  if (outcome.kind !== "investigated") throw Error("Unexpected outcome " + outcome.kind);
  expect(outcome.snapshot.reason).toBe(reason);
  const saved = await query(`SELECT source_revision, observed_at, value FROM evidence
    WHERE school_id=$1 AND case_id=$2 AND id=$3 AND source='investigation'`,
  [a.schoolId, a.caseId, outcome.evidenceId]);
  expect(saved.rows).toEqual([{ source_revision: outcome.fingerprint,
    observed_at: new Date(outcome.observedAt), value: outcome.snapshot }]);
  return outcome;
}

async function nonEvidenceState() {
  const tables = await query<{ tablename: string }>(`SELECT tablename FROM pg_tables
    WHERE schemaname=current_schema() AND tablename NOT IN ('schema_migrations','evidence') ORDER BY tablename`);
  const checksums: string[] = [];
  for (const { tablename } of tables.rows) {
    const key = tablename === "schools" ? "id" : "school_id";
    const { rows } = await query(`SELECT md5(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t))::text) AS digest
      FROM ${escapeIdentifier(tablename)} t WHERE ${key}=ANY($1::uuid[])`, [[a.schoolId, b.schoolId]]);
    checksums.push(rows[0].digest);
  }
  return checksums;
}

it("canonical open case writes only minimized evidence and keeps observation time out of revisions", async () => {
  const before = await nonEvidenceState();
  const first = await run("JOB_FAILED");
  expect(first.snapshot).toMatchObject({
    line: "line-88", captures: 1, failedAttempts: [], enrolment: "absent",
    risk: { flagged: false, cancelled: false },
    capture: { status: "captured", captured: true, amount: 249900, currency: "INR",
      amountRefunded: 0, refundPending: false, disputed: false },
  });
  expect(first.snapshot.sources.map(s => s.kind === "known" && [s.source, s.recordRef])).toEqual([
    ["orders", "line-88"], ["payments", "order-88"], ["payment", "pay-88"], ["risk", "order-88"],
    ["enrolment", "line-88"], ["lesson", "lesson-1"], ["jobs", "job-88"],
  ]);
  console.log("Synthetic case-041", JSON.stringify(first.snapshot), first.fingerprint);
  vi.spyOn(fixtureClock, "now").mockReturnValue(new Date("2027-01-15T06:31:00Z"));
  const again = await run("JOB_FAILED");
  expect(again.observedAt).not.toBe(first.observedAt);
  expect(again.fingerprint).toBe(first.fingerprint);
  expect(await nonEvidenceState()).toEqual(before);
  expect((await query("SELECT id FROM evidence WHERE school_id=$1", [b.schoolId])).rowCount).toBe(0);
});

it("does not infer ownership from another same-price payment or disclose other cases", async () => {
  const other = await login(1);
  expect(await investigate(other, input)).toEqual({ kind: "sign_in" });
  expect(await investigate(null, input)).toEqual({ kind: "sign_in" });
  expect(await investigate(learner, { ...input, caseId: b.caseId })).toEqual({ kind: "sign_in" });
  expect(await investigate(learner, { ...input, courseHint: b.courseId })).toEqual({ kind: "select_order", choices: [] });
  const own = await listOwnedOrderLines(other, a.courseId);
  expect(own).toMatchObject({ kind: "known", value: [{ orderRef: "order-89", amount: 249900 }] });
  if (own.kind !== "known") throw Error();
  const page = await listPaymentsForOrder(own.value[0]);
  expect(page).toMatchObject({ kind: "known", value: { items: [{ paymentRef: "pay-89" }] } });
  if (page.kind !== "known") throw Error();
  expect(() => fetchPayment({ ...page.value.items[0], id: a.primary.paymentId })).toThrow("Unbound");
  expect(() => readEnrolment({ ...own.value[0], schoolId: b.schoolId })).toThrow("Unbound");
  expect((await query("SELECT id FROM evidence WHERE school_id=$1", [a.schoolId])).rowCount).toBe(0);
  await query("DELETE FROM job_history WHERE school_id=$1 AND id=$2", [a.schoolId, a.jobId]);
  await query("DELETE FROM webhook_events WHERE school_id=$1 AND id=$2", [a.schoolId, a.webhookId]);
  await query("DELETE FROM payments WHERE school_id=$1 AND id=$2", scope);
  await run("PAYMENT_PENDING");
});

it("requires an owned selection when ambiguous and excludes multi-line purchases", async () => {
  const second = randomUUID();
  await query(`INSERT INTO orders(school_id,id,ref,learner_id,purchased_at)
    VALUES ($1,$2,'order-90',$3,$4)`, [a.schoolId, second, learner.accountId, a.purchasedAt]);
  const add = (ref: string) => query(`INSERT INTO order_lines(school_id,ref,order_id,learner_id,course_id,
    cohort,amount_paise,currency,term_start,term_end) VALUES ($1,$2,$3,$4,$5,'C',249900,'INR',$6,$7)`,
  [a.schoolId, ref, second, learner.accountId, a.courseId, a.purchasedAt, a.termEnd]);
  await add("line-90");
  const selection = await investigate(learner, input);
  if (selection.kind !== "select_order") throw Error("Selection required");
  expect(selection.choices.map(c => c.label).sort()).toEqual(["order-88", "order-90"]);
  const choice = (label: string) => selection.choices.find(c => c.label === label)!.choice;
  expect(await investigate(learner, { ...input, choice: choice("order-88") }))
    .toMatchObject({ snapshot: { reason: "JOB_FAILED" } });
  await add("line-91");
  expect(await investigate(learner, { ...input, choice: choice("order-90") })).toEqual({
    kind: "unavailable", reason: "MISSING_DATA",
  });
});

it("does not infer job failure from acknowledgement, missing rows or delayed events", async () => {
  await query("UPDATE job_history SET observed_at=$3 WHERE school_id=$1 AND id=$2",
    [a.schoolId, a.jobId, new Date("2027-01-15T06:31:00Z")]);
  const delayed = await run("UNKNOWN_CAUSE");
  vi.spyOn(fixtureClock, "now").mockReturnValue(new Date("2027-01-15T06:32:00Z"));
  expect((await run("JOB_FAILED")).fingerprint).not.toBe(delayed.fingerprint);
  await query("DELETE FROM job_history WHERE school_id=$1 AND id=$2", [a.schoolId, a.jobId]);
  await run("UNKNOWN_CAUSE");
});

it("distinguishes authorisation, inconsistent capture, wrong currency, amount and partial refund", async () => {
  await query(`UPDATE payments SET status='authorized', captured=false, captured_at=NULL
    WHERE school_id=$1 AND id=$2`, scope);
  await run("PAYMENT_PENDING");
  await query("UPDATE payments SET status='captured' WHERE school_id=$1 AND id=$2", scope);
  await run("MISSING_DATA");
  await query(`UPDATE payments SET captured=true, captured_at=$3, currency='USD'
    WHERE school_id=$1 AND id=$2`, [...scope, a.purchasedAt]);
  const mismatch = await run("FINANCIAL_HOLD");
  await query("UPDATE payments SET currency='INR',amount_paise=249901 WHERE school_id=$1 AND id=$2", scope);
  expect((await run("FINANCIAL_HOLD")).fingerprint).not.toBe(mismatch.fingerprint);
  await query("UPDATE payments SET amount_paise=249900,amount_refunded=1 WHERE school_id=$1 AND id=$2", scope);
  expect((await run("FINANCIAL_HOLD")).snapshot.capture?.amountRefunded).toBe(1);
});

it("separates failed attempts, multiple captures and incomplete pages", async () => {
  const extra = (count: number) => query(`INSERT INTO payments(school_id,order_id,provider_account,provider_mode,
    provider_payment_ref,provider_order_ref,status,amount_paise,currency,captured)
    SELECT $1,$2,'fixture-gateway','fixture','pay-' || n,'order-88','failed',249900,'INR',false
    FROM generate_series(1,$3::int) n`, [a.schoolId, a.primary.orderId, count]);
  await extra(9);
  expect((await run("JOB_FAILED")).snapshot.failedAttempts).toHaveLength(9);
  await query(`UPDATE payments SET captured=true,status='captured',captured_at=$2
    WHERE school_id=$1 AND provider_payment_ref='pay-1'`, [a.schoolId, a.purchasedAt]);
  const duplicate = await run("FINANCIAL_HOLD");
  expect(duplicate.snapshot.captures).toBe(2);
  expect(duplicate.snapshot.sources.filter(s => s.source === "payment")).toHaveLength(2);
  await query(`INSERT INTO payments(school_id,order_id,provider_account,provider_mode,provider_payment_ref,
    provider_order_ref,status,amount_paise,currency,captured)
    VALUES ($1,$2,'fixture-gateway','fixture','pay-10','order-88','failed',249900,'INR',false)`,
  [a.schoolId, a.primary.orderId]);
  expect((await run("MISSING_DATA")).snapshot.sources).toContainEqual({
    kind: "unknown", source: "payments", reason: "INCOMPLETE",
  });
});

it("rejects unexpected account, gateway mode and order reference", async () => {
  await query("DELETE FROM job_history WHERE school_id=$1 AND id=$2", [a.schoolId, a.jobId]);
  await query("DELETE FROM webhook_events WHERE school_id=$1 AND id=$2", [a.schoolId, a.webhookId]);
  await query("UPDATE payments SET provider_account='other' WHERE school_id=$1 AND id=$2", scope);
  await run("ACCOUNT_MISMATCH");
  await query("UPDATE payments SET provider_account='fixture-gateway',provider_mode='razorpay_test' WHERE school_id=$1 AND id=$2", scope);
  await run("ACCOUNT_MISMATCH");
  await query("UPDATE payments SET provider_mode='fixture',provider_order_ref='order-89' WHERE school_id=$1 AND id=$2", scope);
  await run("ACCOUNT_MISMATCH");
});

it("reports a timed-out risk source as unknown and rechecks fresh flags", async () => {
  await transaction(async client => {
    await client.query("LOCK TABLE risk_flags IN ACCESS EXCLUSIVE MODE");
    const outcome = await run("MISSING_DATA");
    expect(outcome.snapshot.risk).toBeNull();
    expect(outcome.snapshot.sources).toContainEqual({ kind: "unknown", source: "risk", reason: "TIMEOUT" });
  });
  await query("INSERT INTO risk_flags(school_id,order_id,kind,flagged_at) VALUES ($1,$2,'review',$3)",
    [a.schoolId, a.primary.orderId, a.purchasedAt]);
  await run("FINANCIAL_HOLD");
});

it("distinguishes legitimate release, active enrolment and explicit denial", async () => {
  await query("UPDATE lessons SET release_at=$3 WHERE school_id=$1 AND id=$2",
    [a.schoolId, a.lessonId, new Date("2027-01-17T00:00:00Z")]);
  await run("RELEASE_LATER");
  await query("UPDATE lessons SET release_at=$3 WHERE school_id=$1 AND id=$2", [a.schoolId, a.lessonId, a.purchasedAt]);
  await query(`INSERT INTO enrolments(school_id,order_line_id,learner_id,course_id,cohort,term_start,term_end,granted_at)
    SELECT school_id,id,learner_id,course_id,cohort,term_start,term_end,$3 FROM order_lines
    WHERE school_id=$1 AND id=$2`, [a.schoolId, a.primary.lineId, a.reportedAt]);
  await run("ALREADY_ACTIVE");
  await query("INSERT INTO permission_overrides VALUES ($1,$2,$3,'blocked')",
    [a.schoolId, learner.accountId, a.lessonId]);
  await run("UNKNOWN_CAUSE");
});

it("fails closed on missing refund data, stale risk and conflicting provider details", async () => {
  const original = payments.fetchPayment;
  vi.spyOn(payments, "fetchPayment").mockImplementationOnce(async candidate => {
    const detail = await original(candidate);
    if (detail.kind === "known") detail.value.amount++;
    return detail;
  });
  await run("MISSING_DATA");
  const read = risk.readRisk;
  vi.spyOn(risk, "readRisk").mockImplementationOnce(async line => {
    const fact = await read(line);
    if (fact.kind === "known") fact.observedAt = a.purchasedAt.toISOString();
    return fact;
  });
  expect((await run("MISSING_DATA")).snapshot.sources).toContainEqual({
    kind: "unknown", source: "risk", reason: "STALE",
  });
  // Malformed provider response simulated only in this disposable schema.
  await query("ALTER TABLE payments ALTER COLUMN amount_refunded DROP NOT NULL");
  await query("UPDATE payments SET amount_refunded=NULL WHERE school_id=$1 AND id=$2", scope);
  const malformed = await run("MISSING_DATA");
  expect(malformed.snapshot.capture).toBeNull();
  expect(malformed.snapshot.sources).toContainEqual({ kind: "unknown", source: "payment", reason: "INVALID" });
});

it("cannot use an unbound job or bypass session revocation", async () => {
  await query("UPDATE webhook_events SET payment_id=NULL WHERE school_id=$1 AND id=$2", [a.schoolId, a.webhookId]);
  const unbound = await run("UNKNOWN_CAUSE");
  expect(unbound.snapshot.jobs).toMatchObject({ total: 1, correlatedFailures: 0, acknowledgement: 200 });
  await query("UPDATE sessions SET revoked_at=clock_timestamp() WHERE school_id=$1 AND id=$2",
    [a.schoolId, learner.sessionId]);
  expect(await investigate(learner, input)).toEqual({ kind: "sign_in" });
  expect((await query("SELECT id FROM evidence WHERE school_id=$1 AND case_id=$2", [a.schoolId, a.caseId])).rowCount).toBe(1);
});
