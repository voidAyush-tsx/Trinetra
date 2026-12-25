import { expect, it } from "vitest";
import { attempts, enrolmentFact, payment, request, riskFact } from "../../src/domain/evidence";
import { schoolFixture } from "../../src/server/fixtures";
import { safeRef } from "../../src/server/adapters/shared";

const a = schoolFixture("A");
const details = {
  id: a.primary.paymentId, orderId: a.primary.orderId, account: "fixture-gateway", mode: "fixture",
  paymentRef: "pay-88", orderRef: "order-88", amount: 249900, currency: "INR",
  status: "captured", captured: true, capturedAt: a.purchasedAt.toISOString(),
  refundPending: false, disputed: false,
};

it("requires explicit refund, paise and pagination fields", () => {
  expect(payment.safeParse(details).success).toBe(false);
  expect(payment.safeParse({ ...details, amountRefunded: 0 }).success).toBe(true);
  expect(payment.safeParse({ ...details, amountRefunded: 0, amount: 2499.5 }).success).toBe(false);
  expect(attempts.safeParse({ items: [] }).success).toBe(false);
  expect(attempts.safeParse({ items: [], complete: false }).success).toBe(false);
});

it("keeps absence separate from an unavailable lookup", () => {
  const checkedAt = a.reportedAt.toISOString();
  const unknown = { source: "risk", kind: "unknown", reason: "TIMEOUT", checkedAt };
  expect(riskFact.safeParse(unknown).success).toBe(true);
  expect(riskFact.safeParse({ ...unknown, value: { flagged: false, cancelled: false } }).success).toBe(false);
  expect(enrolmentFact.safeParse({ kind: "known", source: "enrolment", value: "absent",
    recordRef: "line-88", sourceRevision: "a".repeat(64), observedAt: checkedAt }).success).toBe(true);
});

it("does not accept caller-selected identities or retain free-form references", () => {
  for (const key of ["paymentId", "account", "schoolId", "learnerId", "amount"]) {
    expect(request.safeParse({ caseId: a.caseId, [key]: "untrusted" }).success).toBe(false);
  }
  expect(safeRef("pay", "untrusted-provider-content")).toMatch(/^pay-[0-9a-f]{12}$/);
});
