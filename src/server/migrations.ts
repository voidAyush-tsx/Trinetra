import "server-only";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { transaction } from "./db";

type Applied = { version: number; filename: string; checksum: string };

async function manifest(directory:string) {
  const files = (await readdir(directory)).filter(name => name.endsWith(".sql")).sort();
  if (!files.length) throw new Error("No migrations found");
  return Promise.all(files.map(async (filename, i) => {
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(filename) || Number(filename.slice(0, 3)) !== i + 1) {
      throw new Error("Migration numbers must be consecutive from 001");
    }
    const sql = await readFile(join(directory, filename), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    return { version: i + 1, filename, checksum, sql };
  }));

}

export async function migrate(run = transaction, directory = "db/migrations") {
  const migrations=await manifest(directory);
  const applied: string[] = [];
  while (true) {
    const next = await run(async client => {
      // Re-read history under the lock, including when another runner just committed.
      await client.query("SELECT pg_advisory_xact_lock(824615, 1)");
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version integer PRIMARY KEY, filename text NOT NULL UNIQUE,
          checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
        )`);
      const history = await client.query<Applied>(
        "SELECT version, filename, checksum FROM schema_migrations ORDER BY version",
      );
      history.rows.forEach((row, i) => {
        const file = migrations[i];
        if (!file || row.version !== file.version || row.filename !== file.filename ||
            row.checksum !== file.checksum) {
          throw new Error(`Applied migration ${row.version} is missing or changed`);
        }
      });
      const file = migrations[history.rows.length];
      if (!file) return null;
      await client.query(file.sql);
      await client.query("INSERT INTO schema_migrations(version, filename, checksum) VALUES ($1,$2,$3)",
        [file.version, file.filename, file.checksum]);
      return file.filename;
    });
    if (!next) return applied;
    applied.push(next);
  }
}

// LangGraph checkpoint-postgres 1.2.0 has migrations 0 through 5.
// A staging runtime may read migration ledgers but never initialize them.
export async function stagingHistory() {
  return (await manifest("db/migrations")).map(({version,filename,checksum})=>({version,filename,checksum}));
}
