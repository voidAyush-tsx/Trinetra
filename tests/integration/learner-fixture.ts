import { loadEnvConfig } from "@next/env";
import { randomUUID } from "node:crypto";
import { escapeIdentifier } from "pg";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { getConfig } from "../../src/server/config";
import { closePool, query, transaction } from "../../src/server/db";
import { migrate } from "../../src/server/migrations";
import { seedFixtures } from "../../src/server/fixtures";
import { accounts, resolveSession, rotateSession, type Session } from "../../src/server/sessions";
loadEnvConfig(process.cwd());
Object.assign(process.env, { APP_ENV: "test", CLOCK_MODE: "fixture", MODEL_MODE: "fixture", PAYMENTS_MODE: "fixture" });
let schema: string | undefined;
export let learner: Session;

export async function login(index: number) {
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
