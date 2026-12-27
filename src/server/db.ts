import "server-only";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { activeLease, fenceCommit } from "./lease";
import { getConfig } from "./config";

const runtime = globalThis as typeof globalThis & { trinetraPool?: Pool };

export function getPool() {
  if (!runtime.trinetraPool) {
    const config = getConfig();
    const pool = new Pool({
      connectionString: config.APP_ENV === "test" ? config.TEST_DATABASE_URL : config.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 900,
      idleTimeoutMillis: 10_000,
    });
    pool.on("error", () => console.error("Database connection lost"));
    runtime.trinetraPool = pool;
  }
  return runtime.trinetraPool;
}

export function query<T extends QueryResultRow>(text: string, values: unknown[] = []) {
  return getPool().query<T>(text, values);
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await getPool().connect();
  const lease = activeLease.getStore();
  const original = lease?.version;
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await fenceCommit(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    if (lease && original !== undefined) lease.version = original;
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function checkDatabase(): Promise<boolean> {
  // Bound pool acquisition and query together. Destroy a stalled connection.
  const deadline = AbortSignal.timeout(1000);
  let client: PoolClient | undefined;
  try {
    client = await getPool().connect();
    if (deadline.aborted) return false;
    const check = client.query("SELECT 1").then(() => true);
    const timeout = new Promise<false>(resolve => {
      deadline.addEventListener("abort", () => resolve(false), { once: true });
    });
    return await Promise.race([check, timeout]);
  } catch {
    return false;
  } finally {
    client?.release(deadline.aborted);
  }
}

export async function closePool() {
  const pool = runtime.trinetraPool;
  runtime.trinetraPool = undefined;
  await pool?.end();
}
