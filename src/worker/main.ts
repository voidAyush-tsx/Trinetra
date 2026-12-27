import { processRepairTask } from "../server/outbox";
import { loadEnvConfig } from "@next/env";
import { setTimeout as delay } from "node:timers/promises";
import { getConfig } from "../server/config";
import { checkDatabase, closePool } from "../server/db";

async function main() {
  loadEnvConfig(process.cwd(), true);
  getConfig();
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  try {
    let idleMs = 1000;
    while (!stop.signal.aborted) {
      const ready = await checkDatabase();
      if (ready) {
        try {
          if (await processRepairTask()) { idleMs = 1000; continue; }
        } catch {
          console.error("Repair task interrupted. Pending work remains in PostgreSQL.");
        }
      }
      console.log(`Worker heartbeat | idle | database ${ready ? "ready" : "unavailable"}`);
      await delay(idleMs, undefined, { signal: stop.signal });
      idleMs = Math.min(idleMs * 2, 2000);
    }
  } catch (error) {
    if (!stop.signal.aborted) throw error;
  } finally {
    await closePool();
    console.log("Worker stopped");
  }
}

main().catch(() => {
  console.error("Worker failed. Check local configuration.");
  process.exitCode = 1;
});
