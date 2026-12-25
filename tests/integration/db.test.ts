import { loadEnvConfig } from "@next/env";
import { afterAll, expect, it } from "vitest";
import { getConfig } from "../../src/server/config";
import { checkDatabase, closePool, query, transaction } from "../../src/server/db";

loadEnvConfig(process.cwd());
process.env.APP_ENV = "test";
afterAll(closePool);

it("connects only to the configured test database and binds values", async () => {
  const expected = new URL(getConfig().TEST_DATABASE_URL).pathname.slice(1);
  const input = "it's a $1 parameter";
  const { rows } = await query("SELECT current_database() AS name, $1::text AS value", [input]);
  expect(rows).toEqual([{ name: expected, value: input }]);
  expect(await checkDatabase()).toBe(true);
});

it("commits successful work and rolls back failed work without leaking clients", async () => {
  const pid = await transaction(async client => {
    await client.query("CREATE TEMP TABLE probe (id int)");
    return (await client.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
  });
  for (let i = 0; i < 6; i++) {
    await expect(transaction(async client => {
      await client.query("INSERT INTO probe VALUES ($1)", [i]);
      throw new Error("abort probe");
    })).rejects.toThrow("abort probe");
  }
  const { rows } = await query("SELECT pg_backend_pid() AS pid, count(*)::int AS n FROM probe");
  expect(rows).toEqual([{ pid, n: 0 }]);
});
