import { loadEnvConfig } from "@next/env";
import { fixtureClock, localTime } from "../src/server/clock";
import { closePool, transaction } from "../src/server/db";
import { schoolFixture, seedFixtures } from "../src/server/fixtures";
import { migrate } from "../src/server/migrations";
import { schoolCounts } from "../src/server/queries";

async function main() {
  loadEnvConfig(process.cwd(), true);
  if(process.env.APP_ENV==="staging") throw Error("Use staging migration");
  if (process.argv[2] === "migrate") {
    const applied = await migrate();
    console.log("Applied migrations", applied.length, ...applied);
  } else if (process.argv[2] === "seed") {
    const summary = await transaction(async client => {
      const created = await seedFixtures(client);
      const counts = [];
      for (const suffix of ["A", "B"] as const) {
        const { schoolId, ref } = schoolFixture(suffix);
        counts.push({ school: ref, ...await schoolCounts(client, schoolId) });
      }
      return { created, counts };
    });
    console.log("Fixture time", localTime(fixtureClock.now()), "| schools inserted", summary.created.length);
    console.table(summary.counts);
  } else {
    throw new Error("Unknown database command");
  }
}

main().catch((error: unknown) => {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  const message = error instanceof Error && /^(Applied migration|Migration numbers|No migrations|Invalid configuration)/.test(error.message)
    ? error.message : "Check PostgreSQL and migration history";
  console.error("Database command failed", code ?? "", message);
  process.exitCode = 1;
}).finally(closePool);
