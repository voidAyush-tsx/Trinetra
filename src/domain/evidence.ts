import { z } from "zod";

export const source = z.enum(["orders", "payments", "payment", "risk", "enrolment", "lesson", "jobs"]);
export const failure = z.enum(["UNAVAILABLE", "TIMEOUT", "INVALID", "INCOMPLETE", "STALE", "UNAUTHORIZED", "RATE_LIMIT", "LINK_MISMATCH", "RISK_UNAVAILABLE"]);
export const reason = z.enum(["JOB_FAILED", "UNKNOWN_CAUSE", "ACCOUNT_MISMATCH", "PAYMENT_PENDING",
  "FINANCIAL_HOLD", "ALREADY_ACTIVE", "RELEASE_LATER", "MISSING_DATA"]);
export type Reason = z.infer<typeof reason>;
export const revision = z.string().regex(/^[0-9a-f]{64}$/);
export const recordRef = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/);
const instant = z.iso.datetime();
const paise = z.int().nonnegative();
const currency = z.string().regex(/^[A-Z]{3}$/);
const identifier = z.string().min(1).max(100);

export function fact<S extends z.infer<typeof source>, V extends z.ZodType>(name: S, schema: V) {
  return z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("known"), source: z.literal(name), recordRef,
      observedAt: instant, sourceRevision: revision, value: schema }),
    z.strictObject({ kind: z.literal("unknown"), source: z.literal(name), reason: failure, checkedAt: instant }),
  ]);
}

export const learnerSession = z.strictObject({
  sessionId: z.uuid(), schoolId: z.uuid(), accountId: z.uuid(), role: z.literal("learner"), label: identifier,
});
export const request = z.strictObject({
  caseId: z.uuid(), courseHint: z.uuid().optional(), choice: revision.optional(),
});

export const line = z.strictObject({
  schoolId: z.uuid(), learnerId: z.uuid(), courseId: z.uuid(), orderId: z.uuid(), lineId: z.uuid(),
  lineRef: identifier, orderRef: identifier, lineCount: z.int().positive(),
  cohort: identifier, amount: paise.positive(), currency, purchasedAt: instant, start: instant, end: instant,
}).refine(row => Date.parse(row.start) < Date.parse(row.end));
export type Line = z.infer<typeof line>;

export const attempt = z.strictObject({
  id: z.uuid(), orderId: z.uuid(), account: identifier, mode: z.enum(["fixture", "razorpay_test"]),
  paymentRef: identifier, orderRef: identifier, amount: paise.positive(), currency,
  status: z.enum(["created", "authorized", "captured", "failed", "refunded"]),
  captured: z.boolean(), capturedAt: instant.nullable(),
});
export const payment = attempt.extend({
  amountRefunded: paise, refundPending: z.boolean().nullable(), disputed: z.boolean().nullable(),
});
export type Attempt = z.infer<typeof attempt>;
export const attempts = z.strictObject({ complete: z.literal(true), items: z.array(attempt).max(10) });
export const risk = z.strictObject({ flagged: z.boolean(), cancelled: z.boolean() });
export const enrolment = z.enum(["absent", "inactive", "active", "expired", "future"]);
export const lesson = z.strictObject({
  id: z.uuid(), preview: z.boolean(), published: z.boolean(), releaseAt: instant,
  prerequisite: z.uuid().nullable(), blocked: z.boolean(),
});
export const job = z.strictObject({
  id: z.uuid(), ref: identifier, status: identifier, failure: z.boolean(), paymentId: z.uuid().nullable(),
  occurredAt: instant, receivedAt: instant, acknowledgement: z.int().nullable(),
});

export const ordersFact = fact("orders", z.array(line));
export const attemptsFact = fact("payments", attempts);
export const paymentFact = fact("payment", payment);
export const riskFact = fact("risk", risk);
export const enrolmentFact = fact("enrolment", enrolment);
export const lessonFact = fact("lesson", lesson);
export const jobsFact = fact("jobs", z.array(job));
export const collection = z.strictObject({
  payments: attemptsFact, details: z.array(paymentFact).max(10), enrolment: enrolmentFact,
  lesson: lessonFact, risk: riskFact, jobs: jobsFact,
});
export type Collection = z.infer<typeof collection>;

export const reference = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("known"), source, recordRef }),
  z.strictObject({ kind: z.literal("unknown"), source, reason: failure }),
]);

export const snapshot = z.strictObject({
  reason, line: recordRef, sources: z.array(reference).max(16),
  failedAttempts: z.array(recordRef).max(10), captures: z.int().nonnegative().nullable(),
  enrolment: enrolment.nullable(), risk: risk.nullable(),
  rules: z.strictObject({ published: z.boolean(), preview: z.boolean(), releaseAt: instant,
    blocked: z.boolean(), prerequisite: z.boolean() }).nullable(),
  jobs: z.strictObject({ total: z.int().nonnegative(), correlatedFailures: z.int().nonnegative(),
    acknowledgement: z.int().nullable() }).nullable(),
  capture: payment.pick({ status: true, captured: true, amount: true, currency: true,
    amountRefunded: true, refundPending: true, disputed: true }).nullable(),
});
export const result = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("sign_in") }),
  z.strictObject({ kind: z.literal("select_order"),
    choices: z.array(z.strictObject({ choice: revision, label: recordRef })) }),
  z.strictObject({ kind: z.literal("unavailable"), reason: z.literal("MISSING_DATA") }),
  z.strictObject({ kind: z.literal("investigated"), evidenceId: z.uuid(), fingerprint: revision,
    observedAt: instant, snapshot }),
]);
export type Investigation = z.infer<typeof result>;

export function candidate(item: Attempt) {
  return item.captured || item.capturedAt !== null || item.status === "captured" || item.status === "refunded";
}

export function correlatedFailures(facts: Collection, time: string) {
  const { jobs, details } = facts;
  if (jobs.kind === "unknown" || details.length !== 1 || details[0].kind !== "known") return 0;
  const payment = details[0].value;
  const capturedAt = payment.capturedAt;
  if (!payment.captured || payment.status !== "captured" || !capturedAt) return 0;
  return jobs.value.filter(job =>
    job.paymentId === payment.id && job.status === "failed" && job.failure &&
    job.receivedAt >= capturedAt && job.occurredAt >= job.receivedAt && job.occurredAt <= time).length;
}
