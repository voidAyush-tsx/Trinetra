import {scan,processMonitor} from "../server/monitor";
import {lessonOne} from "../server/lesson";
import { runOne } from "../workflow/tasks";
import { loadEnvConfig } from "@next/env";
import { setTimeout as delay } from "node:timers/promises";
import { getConfig } from "../server/config";
import { checkDatabase, closePool } from "../server/db";

async function main() {
  loadEnvConfig(process.cwd(), true);
  if(getConfig().APP_ENV==="staging") throw Error("Use staging drain");
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  try {
    let nextMonitor=0;
    let idleMs = 1000;
    while (!stop.signal.aborted) {
      const ready = await checkDatabase();
      if (ready) {
        if(Date.now()>=nextMonitor) {
          nextMonitor=Date.now()+1000;
          try {
            if(getConfig().APP_ENV==="local" && getConfig().PAYMENTS_MODE==="fixture") await scan(lessonOne.schoolId);
            await processMonitor(lessonOne.schoolId);
          } catch { console.error("Order monitor unavailable"); }
        }
        try {
          if (await runOne()) { idleMs = 1000; continue; }
        } catch {
          console.error("Workflow task interrupted. Pending work remains in PostgreSQL.");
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
