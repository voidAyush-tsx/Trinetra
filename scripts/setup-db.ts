import { loadEnvConfig } from "@next/env";
import { Client, escapeIdentifier } from "pg";
import { getConfig } from "../src/server/config";

async function setup() {
  loadEnvConfig(process.cwd(), true);
  const config = getConfig();
  const dev = new URL(config.DATABASE_URL);
  const test = new URL(config.TEST_DATABASE_URL);
  const database = test.pathname.slice(1);
  // Connect to an existing database on the target server, even for a new test DB.
  test.pathname = dev.host === test.host ? dev.pathname : "/postgres";
  const client = new Client({ connectionString: test.href, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
    if (existing.rowCount) {
      console.log("Test database already exists");
      return;
    }
    // PostgreSQL cannot bind an identifier as a value.
    await client.query(`CREATE DATABASE ${escapeIdentifier(database)}`);
    console.log("Test database created");
  } finally {
    await client.end();
  }
}

setup().catch(() => {
  console.error("Database setup failed. Check local settings, connectivity and CREATEDB access.");
  process.exitCode = 1;
});
