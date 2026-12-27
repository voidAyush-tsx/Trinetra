import { check, source } from "./schemas";
import intake from "./prompts/intake.v1";
import investigator from "./prompts/investigator.v1";
import verifier from "./prompts/verifier.v1";

export const registry = {
  intake: { version: "intake.v1", instructions: intake, tools: [] },
  investigator: { version: "investigator.v1", instructions: investigator, tools: source.options },
  verifier: { version: "verifier.v1", instructions: verifier, tools: check.options },
} as const;
export type Role = keyof typeof registry;

// No argument channel. These aliases map to a single server-bound batch.
// The pilot requires every source even when the proposal omits one.
export function completePlan<T extends string>(proposed: T[], mandatory: readonly T[]) {
  if (new Set(proposed).size !== proposed.length || proposed.some(t => !mandatory.includes(t)))
    throw Error("Invalid tool selection");
  return [...new Set([...proposed,...mandatory])];
}

export function sameSet(actual: string[], expected: string[]) {
  return actual.length === expected.length && new Set(actual).size === actual.length &&
    actual.every(value => expected.includes(value));
}
