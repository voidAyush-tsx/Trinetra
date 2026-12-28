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
      ...(config.APP_ENV==="staging" ? {
        ssl:{rejectUnauthorized:true}, statement_timeout:10000, lock_timeout:3000,
      } : {}),
      max: 5,
      connectionTimeoutMillis: 900,
      idleTimeoutMillis: 10_000,
    });
    pool.on("error", () => console.log(JSON.stringify({severity:"ERROR",code:"DATABASE_LOST"})));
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
    const check = getConfig().APP_ENV==="staging"
      ? client.query(`SELECT 1 WHERE
          (SELECT jsonb_agg(jsonb_build_object('version',version,'filename',filename,'checksum',checksum)
            ORDER BY version) FROM schema_migrations)=$1::jsonb
          AND (SELECT array_agg(v ORDER BY v) FROM checkpoint_migrations)=ARRAY[0,1,2,3,4,5]`,
          [JSON.stringify(await (await import("./migrations")).stagingHistory())]).then(r=>r.rowCount===1)
      : client.query("SELECT 1").then(()=>true);
    if (deadline.aborted) return false;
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
