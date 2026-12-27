import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { failure } from "../../domain/evidence";
import { getClock } from "../clock";
import { transaction } from "../db";

export function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Only display short synthetic references. Never mirror free-form gateway data.
export function safeRef(kind: string, ref: string) {
  return new RegExp(`^${kind}-[0-9]{1,6}$`).test(ref) ? ref : `${kind}-${fingerprint(ref).slice(0, 12)}`;
}

export const now = () => getClock().now().toISOString();

// Reuse the fixture readers under the command's locks. Serialize the parallel
// adapter callbacks on this single connection, never the outer provider read.
const fixtureReads = new AsyncLocalStorage<{ client: PoolClient; tail: Promise<void> }>();
export function withFixtureReads<T>(client: PoolClient, read: () => Promise<T>) {
  return fixtureReads.run({ client, tail: Promise.resolve() }, read);
}

export function checked<T>(work: (client: PoolClient) => Promise<T>) {
  const scope = fixtureReads.getStore();
  if (scope) {
    const result = scope.tail.then(() => work(scope.client));
    scope.tail = result.then(() => {}, () => {});
    return result;
  }
  return transaction(async client => {
    await client.query("SET LOCAL statement_timeout = '750ms'");
    return work(client);
  });
}

export class SourceError extends Error {
  constructor(readonly reason:z.infer<typeof failure>) { super(reason); }
}

export class Incomplete extends Error {}

// Bound the entire operation as well as each SQL statement. Only reads race
// this deadline. A late source cannot write a snapshot or change the result.
export async function lookup<T extends z.ZodType>(
  contract: T, source: string, read: () => Promise<{ value: unknown; ref: string }>,
): Promise<z.output<T>> {
  let timer: NodeJS.Timeout | undefined;
  const unknown = (reason: z.infer<typeof failure>) =>
    contract.parse({ kind: "unknown", source, reason, checkedAt: now() });
  try {
    const timeout = new Promise<null>(resolve => {
      timer = setTimeout(() => resolve(null), 1800);
    });
    const data = await Promise.race([read(), timeout]);
    if (!data) return unknown("TIMEOUT");
    return contract.parse({ kind: "known", source, value: data.value, recordRef: data.ref,
      observedAt: now(), sourceRevision: fingerprint(data.value) });
  } catch (error) {
    if (error instanceof SourceError) return unknown(error.reason);
    if (error instanceof Incomplete) return unknown("INCOMPLETE");
    if (error instanceof z.ZodError) return unknown("INVALID");
    return unknown(error instanceof Error && "code" in error && error.code === "57014" ? "TIMEOUT" : "UNAVAILABLE");
  } finally {
    clearTimeout(timer);
  }
}
