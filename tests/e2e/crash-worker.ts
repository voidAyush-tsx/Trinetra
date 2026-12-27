// Isolated process fault. The callback runs only after the real commit,
// before the execute node can publish its next checkpoint.
import { query } from "../../src/server/db";
import { runOne } from "../../src/workflow/tasks";

async function crash() {
  const row=(await query("SELECT current_schema() AS name")).rows[0];
  if (process.env.APP_ENV!=="test" || !/^(browser|evidence)_[a-f0-9]{32}$/.test(row.name)) throw Error("Wrong schema");
  await runOne(()=>process.kill(process.pid,"SIGKILL"));
  throw Error("Commit hook not reached");
}
crash().catch(()=>{ process.exitCode=1; });
