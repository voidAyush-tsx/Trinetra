import {getConfig} from "../src/server/config";
import {checkDatabase,closePool} from "../src/server/db";
import {migrate} from "../src/server/migrations";
import {begin,measured} from "../src/server/telemetry";
import {checkpoint} from "../src/workflow/checkpoint";
import {runOne} from "../src/workflow/tasks";
import {lessonOne} from "../src/server/lesson";
import {processMonitor} from "../src/server/monitor";

const command=process.argv[2];
const stop=new AbortController();
for(const signal of ["SIGTERM","SIGINT"]) process.once(signal,()=>stop.abort());

async function drain() {
  // No waiting for future work. A job deadline is the outer fail-safe for a
  // stuck dependency. Any abandoned lease is fenced by the original worker.
  const until=performance.now()+40000;
  let count=0;
  for(let i=0;i<20 && !stop.signal.aborted && performance.now()<until;i++) {
    begin("heartbeat",undefined,count)();
    const monitor=await measured("monitor",undefined,()=>processMonitor(lessonOne.schoolId),n=>n?"ok":"idle");
    if(monitor) count++;
    if(stop.signal.aborted || performance.now()>=until) break;
    const worked=await runOne();
    if(worked) count++;
    if(!worked && !monitor) break;
  }
  begin("heartbeat",undefined,count)(stop.signal.aborted?"stopped":"idle");
}

async function main() {
  if(process.env.NODE_ENV!=="production" || getConfig().APP_ENV!=="staging") throw Error();
  if(command==="validate") return;
  if(command==="migrate") return measured("migration",undefined,async()=>{
    await migrate();
    await checkpoint(true);
    if(!await checkDatabase()) throw Error();
  });
  if(command!=="worker") throw Error();
  if(!await checkDatabase()) {
    begin("heartbeat")("unavailable");
    throw Error();
  }
  await measured("drain",undefined,drain);
}
main().catch(()=>{
  console.log(JSON.stringify({severity:"ERROR",code:"STAGING_CHECK_FAILED"}));
  process.exitCode=1;
}).finally(closePool);
