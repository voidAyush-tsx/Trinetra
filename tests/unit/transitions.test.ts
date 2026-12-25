import { expect, it } from "vitest";
import { transition, transitions, type Change, type State } from "../../src/domain/transitions";
import type { Decision } from "../../src/domain/policy";

const states = Object.keys(transitions) as State[];
const receipt = { operationId: "operation", evidenceId: "proof", lessonAllowed: true,
  receiptRef: "receipt", delivered: true };
const retry = { type: "RETRY", absenceConfirmed: true, safeToRetry: true, evidenceId: "proof" } as const;
const current = (state: State) => ({ state, version: 4, retryUsed: false });
const decision: Decision = { kind: "ALLOW", reason: "JOB_FAILED", flags: [], policyVersion: 3,
  evidenceRefs: ["evidence"], ruleIds: ["JOB_FAILED"] };

it("permits only the declared edges and requires a fresh investigation before READY", () => {
  const actions: Change[] = [
    { type: "IDENTIFIED" }, { type: "INVESTIGATING" }, { type: "EXECUTING" }, { type: "OUTCOME_UNKNOWN" },
    { type: "VERIFYING" }, { type: "REOPENED" }, { type: "HANDOFF" },
    { type: "NOTICE_PENDING", verification: receipt }, { type: "CLOSED", receipt },
  ];
  expect(states).toHaveLength(15);
  for (const state of states) {
    for (const action of actions) {
      const move = () => transition(current(state), 4, action);
      const allowed: readonly string[] = transitions[state];
      if (allowed.includes(action.type) && !(state === "OUTCOME_UNKNOWN" && action.type === "INVESTIGATING"))
        expect(move()).toMatchObject({ state: action.type, version: 5 });
      else expect(move).toThrow();
    }
    const ready = () => transition(current(state), 4, { type: "DECIDED", decision });
    if (state === "INVESTIGATING") expect(ready().state).toBe("READY");
    else expect(ready).toThrow();
  }
  for (const state of ["WAITING_PAYMENT", "AWAITING_APPROVAL", "REOPENED"] as const)
    expect(transition(current(state), 4, { type: "INVESTIGATING" }).state).toBe("INVESTIGATING");
});

it("allows only one safe return from unknown outcome with conclusive evidence", () => {
  const unknown = current("OUTCOME_UNKNOWN");
  for (const invalid of [{ absenceConfirmed: false }, { safeToRetry: false }, { evidenceId: "" }])
    expect(() => transition(unknown, 4, { ...retry, ...invalid })).toThrow();
  expect(transition(unknown, 4, retry)).toEqual({ state: "INVESTIGATING", version: 5, retryUsed: true });
  expect(() => transition({ ...unknown, retryUsed: true }, 4, retry)).toThrow();
  expect(() => transition(current("REOPENED"), 4, retry)).toThrow();
  expect(transition(unknown, 4, { type: "VERIFYING" }).state).toBe("VERIFYING");
  expect(transition(unknown, 4, { type: "HANDOFF" }).state).toBe("HANDOFF");
});

it("never closes without both verified access and a delivery receipt", () => {
  for (const state of states) {
    const close = () => transition(current(state), 4, { type: "CLOSED", receipt });
    if (state !== "NOTICE_PENDING") expect(close).toThrow();
    else expect(close().state).toBe("CLOSED");
    for (const missing of [{ operationId: "" }, { evidenceId: "" }, { lessonAllowed: false },
      { receiptRef: " " }, { delivered: false }]) {
      expect(() => transition(current(state), 4, { type: "CLOSED", receipt: { ...receipt, ...missing } })).toThrow();
    }
  }
  expect(() => transition(current("VERIFYING"), 4, { type: "NOTICE_PENDING",
    verification: { ...receipt, lessonAllowed: false } })).toThrow();
});

it("rejects an obsolete case version or unscheduled wait", () => {
  expect(() => transition(current("READY"), 3, { type: "EXECUTING" })).toThrow("version");
  expect(() => transition(current("INVESTIGATING"), 4, { type: "DECIDED",
    decision: { ...decision, kind: "WAIT", reason: "PAYMENT_PENDING" } })).toThrow("recheck");
});
