import { loadEnvConfig } from "@next/env";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { getConfig } from "../../src/server/config";
import { closePool, query, transaction } from "../../src/server/db";
import { migrate } from "../../src/server/migrations";
import { seedFixtures } from "../../src/server/fixtures";

async function run() {
  loadEnvConfig(process.cwd(), true);
  const schema = "browser_" + randomUUID().replaceAll("-", "");
  Object.assign(process.env, {
    APP_ENV: "test", CLOCK_MODE: "fixture", MODEL_MODE: "fixture", PAYMENTS_MODE: "fixture",
    PGOPTIONS: `-c search_path=${schema}`,
  });
  const db = await query("SELECT current_database() AS name");
  if (db.rows[0].name !== new URL(getConfig().TEST_DATABASE_URL).pathname.slice(1)) throw Error("Wrong test DB");
  await query(`CREATE SCHEMA ${schema}`);
  try {
    if ((await query("SELECT current_schema() AS name")).rows[0].name !== schema) throw Error("Wrong schema");
    await migrate();
    await transaction(seedFixtures);
    const result = spawnSync("playwright", ["test", ...process.argv.slice(2)], {
      stdio: "inherit",
      env: { ...process.env, NODE_OPTIONS: "--conditions=react-server" },
    });
    process.exitCode = result.status ?? 1;
  } finally {
    await query(`DROP SCHEMA ${schema} CASCADE`);
  }
}

run().catch(() => {
  console.error("Browser fixture setup or cleanup failed. Check the local test database.");
  process.exitCode = 1;
}).finally(closePool);
