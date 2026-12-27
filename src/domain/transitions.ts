import type { Decision } from "./policy";

export const transitions = {
  OPEN: ["IDENTIFIED", "NEEDS_IDENTITY", "HANDOFF"],
  IDENTIFIED: ["INVESTIGATING", "NEEDS_IDENTITY", "HANDOFF"],
  INVESTIGATING: ["NEEDS_IDENTITY", "WAITING_PAYMENT", "AWAITING_APPROVAL", "READY", "EXPLAINED", "HANDOFF"],
  NEEDS_IDENTITY: ["IDENTIFIED", "HANDOFF"],
  WAITING_PAYMENT: ["INVESTIGATING", "HANDOFF"],
  AWAITING_APPROVAL: ["INVESTIGATING", "HANDOFF"],
  READY: ["EXECUTING", "HANDOFF", "INVESTIGATING"],
  EXECUTING: ["OUTCOME_UNKNOWN", "VERIFYING", "HANDOFF"],
  OUTCOME_UNKNOWN: ["VERIFYING", "HANDOFF", "INVESTIGATING"],
  VERIFYING: ["NOTICE_PENDING", "HANDOFF"],
  NOTICE_PENDING: ["CLOSED", "HANDOFF"],
  CLOSED: ["REOPENED"],
  EXPLAINED: ["REOPENED"],
  HANDOFF: ["REOPENED"],
  REOPENED: ["INVESTIGATING", "HANDOFF"],
} as const;
export type State = keyof typeof transitions;
export type CaseState = { state: State; version: number; retryUsed: boolean };
export type Verification = { operationId: string; evidenceId: string; lessonAllowed: boolean };
export type Change =
  | { type: "IDENTIFIED" | "INVESTIGATING" | "EXECUTING" | "OUTCOME_UNKNOWN" | "VERIFYING" | "REOPENED" }
  | { type: "HANDOFF"; reason?: string; team?: "billing" | "support" | "course admin" }
  | { type: "DECIDED"; decision: Decision }
  | { type: "RETRY"; absenceConfirmed: boolean; safeToRetry: boolean; evidenceId: string }
  | { type: "NOTICE_PENDING"; verification: Verification }
  | { type: "CLOSED"; receipt: Verification & { delivered: boolean; receiptRef: string } };

const destination = {
  BLOCK: "NEEDS_IDENTITY", CLARIFY: "NEEDS_IDENTITY", HOLD: "HANDOFF", WAIT: "WAITING_PAYMENT",
  REVIEW: "AWAITING_APPROVAL", ALLOW: "READY", EXPLAIN: "EXPLAINED",
} as const;

export function transition(current: CaseState, expectedVersion: number, change: Change): CaseState {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || current.version !== expectedVersion)
    throw Error("Case version conflict");
  const next = change.type === "DECIDED" ? destination[change.decision.kind] :
    change.type === "RETRY" ? "INVESTIGATING" : change.type;
  const allowed: readonly State[] = transitions[current.state];
  if (!allowed.includes(next)) throw Error("Invalid case transition");
  if (change.type === "RETRY" || (current.state === "OUTCOME_UNKNOWN" && next === "INVESTIGATING")) {
    if (current.state !== "OUTCOME_UNKNOWN" || change.type !== "RETRY" || current.retryUsed !== false ||
        !change.evidenceId || change.absenceConfirmed !== true || change.safeToRetry !== true)
      throw Error("Unsafe outcome retry");
  }
  if (next === "NOTICE_PENDING" || next === "CLOSED") {
    const proof = change.type === "CLOSED" ? change.receipt :
      change.type === "NOTICE_PENDING" ? change.verification : null;
    if (!proof?.operationId || !proof.evidenceId || proof.lessonAllowed !== true)
      throw Error("Missing repair verification");
    if (change.type === "CLOSED" && (change.receipt.delivered !== true || !change.receipt.receiptRef?.trim()))
      throw Error("Missing repair receipt");
  }
  if (change.type === "DECIDED" && change.decision.kind === "WAIT" &&
      !Number.isSafeInteger(change.decision.nextCheckAt)) throw Error("Missing recheck time");
  return { state: next, version: current.version + 1, retryUsed: current.retryUsed || change.type === "RETRY" };
}
