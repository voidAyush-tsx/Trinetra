import { attempt, candidate, collection, correlatedFailures, line, revision, type Collection, type Line } from "./evidence";

export const defaults = { freshnessMs: 60_000, graceMs: 120_000 } as const;

export type Controls = {
  idempotentAdapter: boolean; verifierAvailable: boolean; killSwitch: boolean; groupPaused: boolean;
  freshnessMs: number; graceMs: number;
};

export type PolicyInput = {
  now: number;
  identity: "verified" | "missing" | "mismatch";
  schoolId: string; learnerId: string; courseId: string; lessonId: string;
  policy: { version: number; max_grants: number; requires_confirmed_job_failure: boolean } | null;
  controls: Controls;
  restricted: boolean;
  previousGrant: boolean;
  firstWaitAt: number | null;
  approval: { policyVersion: number; revision: string; expiresAt: number } | null;
  probe: { resourceId: string | null; reason: string; checkedAt: number } | null;
  evidence: "ambiguous" | "unavailable" | "unsupported" | {
    line: Line; facts: Collection; orderCheckedAt: string; evidenceId: string; revision: string;
  };
};

const effects = {
  IDENTITY_REQUIRED: "BLOCK", IDENTITY_MISMATCH: "BLOCK", SELECT_ORDER: "CLARIFY",
  MISSING_DATA: "HOLD", STALE_DATA: "HOLD", PROVIDER_MISMATCH: "HOLD", ORDER_MISMATCH: "HOLD",
  WRONG_AMOUNT: "HOLD", WRONG_CURRENCY: "HOLD", CONFLICTING_CAPTURE: "HOLD", MISSING_CAPTURE_TIME: "HOLD",
  DISPUTE: "HOLD", REFUND: "HOLD", REFUND_PENDING: "HOLD", CANCELLED: "HOLD", RESTRICTED_ACCOUNT: "HOLD",
  PAYMENT_FAILED: "HOLD", PAYMENT_TIMEOUT: "HOLD", PAYMENT_PENDING: "WAIT",
  UNSUPPORTED_PURCHASE: "HOLD", EXPIRED: "HOLD", WRONG_COHORT: "HOLD", REVOKED: "HOLD",
  UNPROTECTED_LESSON: "HOLD", ACCESS_DENIED: "HOLD", ALREADY_ACTIVE: "EXPLAIN",
  RELEASE_LATER: "EXPLAIN", PREREQUISITE: "EXPLAIN",
  UNSUPPORTED_ADAPTER: "HOLD", NO_VERIFIER: "HOLD", PAUSED: "HOLD", KILL_SWITCH: "HOLD",
  GRANT_LIMIT: "HOLD", RESTRICTED_COURSE: "REVIEW", UNKNOWN_CAUSE: "REVIEW",
  AGENT_REVIEW: "REVIEW", INVALID_APPROVAL: "REVIEW", PROPAGATION_GRACE: "WAIT", JOB_FAILED: "ALLOW", APPROVED: "ALLOW",
} as const;
type Reason = keyof typeof effects;
export type Decision = {
  kind: typeof effects[Reason]; reason: Reason; flags: Reason[]; ruleIds: string[];
  evidenceRefs: string[]; policyVersion: number | null; nextCheckAt?: number;
  team?: "billing" | "support"; explanation?: string;
};

const billing = new Set<Reason>(["MISSING_DATA", "STALE_DATA", "PROVIDER_MISMATCH", "ORDER_MISMATCH",
  "WRONG_AMOUNT", "WRONG_CURRENCY", "CONFLICTING_CAPTURE", "MISSING_CAPTURE_TIME", "DISPUTE",
  "REFUND", "REFUND_PENDING", "CANCELLED", "RESTRICTED_ACCOUNT", "PAYMENT_FAILED", "PAYMENT_TIMEOUT"]);

const explanations: Partial<Record<Reason, string>> = {
  ALREADY_ACTIVE: "Access is available. Sign in again with the account used for this course.",
  RELEASE_LATER: "This lesson is scheduled for a later date.",
  PREREQUISITE: "Complete the required lesson first.",
};

// Times are epoch milliseconds supplied by the controller. No ticket text, clock,
// database lookup or manager assertion from the request is part of this decision.
export function evaluatePolicy(input: PolicyInput): Decision {
  const { now, policy, controls, evidence, approval, probe } = input;
  const trace: string[] = [];
  const refs: string[] = [];
  function decide(reason: Reason, flags: Reason[] = [], nextCheckAt?: number): Decision {
    const kind = effects[reason];
    const result: Decision = { kind, reason, flags, ruleIds: [...trace, reason, ...flags],
      policyVersion: policy?.version ?? null, evidenceRefs: refs };
    if (kind === "HOLD") result.team = billing.has(reason) ? "billing" : "support";
    if (nextCheckAt !== undefined) result.nextCheckAt = nextCheckAt;
    if (explanations[reason]) result.explanation = explanations[reason];
    return result;
  }
  if (input.identity !== "verified" || !input.schoolId || !input.learnerId)
    return decide(input.identity === "mismatch" ? "IDENTITY_MISMATCH" : "IDENTITY_REQUIRED");
  if (evidence && typeof evidence === "object" && evidence.line && (evidence.line.schoolId !== input.schoolId ||
      evidence.line.learnerId !== input.learnerId)) return decide("IDENTITY_MISMATCH");
  trace.push("IDENTITY_VERIFIED");
  if (evidence === "ambiguous") return decide("SELECT_ORDER");
  if (evidence === "unsupported") return decide("UNSUPPORTED_PURCHASE");
  if (!controls || !evidence || typeof evidence !== "object" || !line.safeParse(evidence.line).success ||
      !collection.safeParse(evidence.facts).success || !evidence.evidenceId ||
      !revision.safeParse(evidence.revision).success || !Number.isSafeInteger(now) || !Number.isFinite(+new Date(now)) ||
      !policy || !Number.isSafeInteger(policy.version) || policy.version <= 0 ||
      typeof policy.requires_confirmed_job_failure !== "boolean" ||
      !Number.isSafeInteger(controls.freshnessMs) || controls.freshnessMs <= 0 ||
      !Number.isSafeInteger(controls.graceMs) || controls.graceMs <= 0) return decide("MISSING_DATA");
  refs.push(evidence.evidenceId);
  trace.push("OWNED_LINE");
  const { line: order, facts } = evidence;
  const { payments, risk, details, lesson, enrolment, jobs } = facts;
  const observations = [payments, risk, ...details, lesson, enrolment, jobs];
  const fresh = (at: number) => at <= now && now - at <= controls.freshnessMs;
  const holds = new Set<Reason>();
  for (const fact of observations) {
    if (fact.kind === "unknown") holds.add(fact.reason === "STALE" ? "STALE_DATA" : "MISSING_DATA");
    else if (!fresh(Date.parse(fact.observedAt))) holds.add("STALE_DATA");
  }
  if (!fresh(Date.parse(evidence.orderCheckedAt))) holds.add("STALE_DATA");
  if (Date.parse(order.purchasedAt) > now) holds.add("MISSING_DATA");
  const items = payments.kind === "known" ? payments.value.items : [];
  if (!items.length) holds.add("MISSING_DATA");
  const captures = items.filter(candidate);
  if (captures.length > 1 || captures.length !== details.length ||
      new Set(items.map(p => p.id)).size !== items.length ||
      new Set(items.map(p => p.paymentRef)).size !== items.length) holds.add("CONFLICTING_CAPTURE");
  for (const p of items) {
    if (p.mode !== "fixture" || p.account !== "fixture-gateway") holds.add("PROVIDER_MISMATCH");
    if (p.orderId !== order.orderId || p.orderRef !== order.orderRef) holds.add("ORDER_MISMATCH");
    if (p.amount !== order.amount) holds.add("WRONG_AMOUNT");
    if (p.currency !== order.currency || p.currency !== "INR") holds.add("WRONG_CURRENCY");
    if (p.status === "refunded") holds.add("REFUND");
    if (candidate(p) && (p.status !== "captured" || !p.captured)) holds.add("CONFLICTING_CAPTURE");
    if (p.captured && !p.capturedAt) holds.add("MISSING_CAPTURE_TIME");
    if (p.capturedAt && (Date.parse(p.capturedAt) > now || Date.parse(p.capturedAt) < Date.parse(order.purchasedAt)))
      holds.add("CONFLICTING_CAPTURE");
  }
  for (const [index, detail] of details.entries()) {
    if (detail.kind !== "known") continue;
    const p = detail.value;
    if (attempt.keyof().options.some(key => p[key] !== captures[index]?.[key])) holds.add("CONFLICTING_CAPTURE");
    if (p.disputed===null || p.refundPending===null) holds.add("MISSING_DATA");
    if (p.disputed) holds.add("DISPUTE");
    if (p.amountRefunded !== 0) holds.add("REFUND");
    if (p.refundPending) holds.add("REFUND_PENDING");
  }
  if (risk.kind === "known") {
    if (risk.value.cancelled) holds.add("CANCELLED");
    if (risk.value.flagged) holds.add("RESTRICTED_ACCOUNT");
  }
  if (holds.size) {
    const [first, ...others] = holds;
    return decide(first, others);
  }
  trace.push("FRESH_EVIDENCE", "FINANCIAL_CLEAR");
  if (!captures.length) {
    if (!items.some(p => p.status === "authorized" || p.status === "created")) return decide("PAYMENT_FAILED");
    const start = input.firstWaitAt === null ? now : input.firstWaitAt;
    if (!Number.isSafeInteger(start) || start > now) return decide("MISSING_DATA");
    const next = [start + 30_000, start + 120_000].find(deadline => deadline > now);
    return next ? decide("PAYMENT_PENDING", [], next) : decide("PAYMENT_TIMEOUT");
  }
  trace.push("FULL_CAPTURE");
  if (lesson.kind !== "known" || enrolment.kind !== "known" || jobs.kind !== "known") return decide("MISSING_DATA");
  const rules = lesson.value;
  if (order.lineCount !== 1 || order.courseId !== input.courseId || rules.id !== input.lessonId)
    return decide("UNSUPPORTED_PURCHASE");
  if (order.cohort !== "C") return decide("WRONG_COHORT");
  if (now >= Date.parse(order.end) || enrolment.value === "expired") return decide("EXPIRED");
  if (enrolment.value === "inactive") return decide("REVOKED");
  if (rules.blocked) return decide("ACCESS_DENIED");
  if (rules.preview || !rules.published) return decide("UNPROTECTED_LESSON");
  if (now < Date.parse(order.start) || now < Date.parse(rules.releaseAt)) return decide("RELEASE_LATER");
  if (rules.prerequisite) return decide("PREREQUISITE");
  if (enrolment.value === "active") {
    if (controls.verifierAvailable !== true || !probe || probe.resourceId !== rules.id || !fresh(probe.checkedAt)) return decide("NO_VERIFIER");
    return decide(probe.reason === "ALLOWED" ? "ALREADY_ACTIVE" : "ACCESS_DENIED");
  }
  if (enrolment.value !== "absent") return decide("MISSING_DATA");
  trace.push("ORIGINAL_TERM", "PROTECTED_DUE", "ABSENCE_CONFIRMED");
  if (controls.idempotentAdapter !== true) return decide("UNSUPPORTED_ADAPTER");
  if (controls.verifierAvailable !== true) return decide("NO_VERIFIER");
  if (controls.killSwitch !== false) return decide("KILL_SWITCH");
  if (controls.groupPaused !== false) return decide("PAUSED");
  if (policy.max_grants !== 1 || input.previousGrant !== false) return decide("GRANT_LIMIT");
  if (typeof input.restricted !== "boolean") return decide("MISSING_DATA");
  trace.push("IDEMPOTENT_ADAPTER", "VERIFIER_AVAILABLE", "WRITES_ENABLED", "GRANT_AVAILABLE");
  const failed = jobs.value.length > 0 && correlatedFailures(facts, new Date(now).toISOString()) === jobs.value.length;
  const reviews: Reason[] = [];
  if (input.restricted) reviews.push("RESTRICTED_COURSE");
  if (!failed) reviews.push("UNKNOWN_CAUSE");
  if (approval && (approval.policyVersion !== policy.version || approval.revision !== evidence.revision ||
      !Number.isFinite(approval.expiresAt) || approval.expiresAt <= now)) return decide("INVALID_APPROVAL", reviews);
  if (reviews.length && (!approval || (!failed && policy.requires_confirmed_job_failure)))
    return decide(reviews[0], reviews.slice(1));
  if (approval) trace.push("APPROVAL_MATCHED");
  if (!captures[0].capturedAt) return decide("MISSING_CAPTURE_TIME");
  const graceEnd = Date.parse(captures[0].capturedAt) + controls.graceMs;
  if (now < graceEnd) return decide("PROPAGATION_GRACE", reviews, graceEnd);
  trace.push("GRACE_ELAPSED");
  return decide(approval ? "APPROVED" : "JOB_FAILED", reviews);
}
