import {loadEnvConfig} from "@next/env";
import {spawn} from "node:child_process";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {mkdir,readFile,readdir,rename,unlink,writeFile} from "node:fs/promises";
import {createConnection} from "node:net";
import {createInterface} from "node:readline";
import {getConfig} from "../src/server/config";
import {closePool,query,transaction} from "../src/server/db";
import {migrate} from "../src/server/migrations";
import {seedFixtures} from "../src/server/fixtures";
import {fixtureClock,getClock} from "../src/server/clock";
import {accounts,rotateSession,resolveSession} from "../src/server/sessions";
import {lessonOne} from "../src/server/lesson";
import {runAccount,startRun,presenter} from "../src/server/demo-faults";
import {processMonitor} from "../src/server/monitor";
import {submit} from "../src/server/case-api";
import {runOne} from "../src/workflow/tasks";

const root=".trinetra-demo", origin="http://127.0.0.1:3200", school=lessonOne.schoolId;
const command=process.argv[2];
const keys=["OPENAI_API_KEY","RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET",
  "RAZORPAY_ACCOUNT_ID","RAZORPAY_TEST_ORDER_ID","RAZORPAY_TEST_PAYMENT_ID"];
let stage="Node 24 required (see .nvmrc). Switch to Node 24 LTS before running pnpm demo:*";
function check(ok:unknown,message:string):asserts ok {
  if(!ok) {stage=message;throw Error(message);}
}
function pidAlive(pid:number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function portOpen(port:number) {
  return new Promise<boolean>(resolve => {
    const socket = createConnection({ host: "127.0.0.1", port });
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => { socket.destroy(); resolve(false); });
  });
}
async function clearStaleLockIfSafe() {
  const lockPath = root + "/lock";
  const raw = await readFile(lockPath, "utf8").catch(() => null);
  if (raw === null) return;
  const lockPid = Number(raw.trim());
  const beatRaw = await readFile(root + "/heartbeat", "utf8").catch(() => null);
  const beat = beatRaw ? (JSON.parse(beatRaw) as { pid?: number; time?: number }) : null;
  const workerAlive = beat?.pid ? pidAlive(beat.pid) : false;
  const beatFresh = beat?.time ? Math.abs(Date.now() - beat.time) < 15000 : false;
  const appListening = await portOpen(3200);
  if (!pidAlive(lockPid) && !workerAlive && !beatFresh && !appListening) {
    await unlink(lockPath).catch(() => {});
    console.log("Removed stale demo lock (PID", lockPid, "not running, heartbeat stale, port 3200 free).");
  }
}
async function prepare() {
  stage="Migrate and seed the new namespace";
  await migrate();
  await transaction(seedFixtures);
  const manager=await resolveSession((await rotateSession(undefined,accounts[3]))!);
  check(manager,"Missing manager");
  stage="Stage denied lesson and incident";
  const blocked=await startRun(manager,{scenario:"BLOCK_LESSON"});
  check(blocked,"Cannot create blocked fixture");
  const learner=await resolveSession((await rotateSession(undefined,await runAccount(blocked.id)))!);
  check(learner,"Missing learner");
  // Run the actual scheduled probes in this CLI process only, ending at demo noon.
  const now=fixtureClock.now;
  const end=+now();
  try {
    fixtureClock.now=()=>new Date(end-20000);
    const result=await submit(new Request(origin+"/api/cases",{method:"POST",headers:{"Idempotency-Key":"stage"},
      body:JSON.stringify({message:"I paid for SQL Basics but Lesson 1 is locked."})}),learner);
    check(result.status===202,"Staging submission failed");
    for(const offset of [-20,-20,-15,0]) {
      fixtureClock.now=()=>new Date(end+offset*1000);
      check(await runOne(),"Expected a scheduled verification task");
    }
  } finally {fixtureClock.now=now;}
  await startRun(manager,{scenario:"THREE_FAILURES"});
  for(let n=0;n<3;n++) check(await processMonitor(school),"Missing incident review");
  const main=await startRun(manager,{scenario:"LOST_RESPONSE"});
  check(main,"Cannot create main learner");
  return main.id;
}

async function inspect(schema:string,main:string) {
  stage="Check migrations, accounts and sample lesson";
  const files=(await readdir("db/migrations")).filter(f=>f.endsWith(".sql")).sort();
  const history=(await query("SELECT version,filename,checksum FROM schema_migrations ORDER BY version")).rows;
  check(files.length && files.length===history.length,"Pending or unknown migrations. Run pnpm demo:new");
  for(const [i,file] of files.entries()) {
    const digest=createHash("sha256").update(await readFile("db/migrations/"+file)).digest("hex");
    check(history[i].version===i+1 && history[i].filename===file && history[i].checksum===digest,"Migration mismatch "+file);
  }
  for(const a of accounts) check((await query("SELECT 1 FROM accounts WHERE school_id=$1 AND id=$2 AND ref=$3 AND role=$4",
    [school,a.id,a.label,a.role])).rowCount,"Missing account "+a.label);
  check((await query(`SELECT 1 FROM lessons l JOIN courses c ON c.school_id=l.school_id AND c.id=l.course_id
    WHERE l.school_id=$1 AND l.id=$2 AND l.course_id=$3 AND l.published AND NOT l.is_preview
    AND l.release_at<=$4 AND c.title='SQL Basics' AND l.title='Lesson 1'`,[school,lessonOne.lessonId,lessonOne.courseId,getClock().now()])).rowCount,"Missing paid lesson");
  const row=(await query(`SELECT
    (SELECT id FROM demo_runs WHERE school_id=$1 AND scenario='LOST_RESPONSE' AND id=$2) AS main,
    (SELECT c.id FROM demo_runs r JOIN cases c ON c.school_id=r.school_id AND c.learner_id=r.learner_id
      WHERE r.school_id=$1 AND r.scenario='BLOCK_LESSON' AND c.state='handoff' LIMIT 1) AS blocked,
    (SELECT i.id FROM incidents i JOIN detections d ON d.school_id=i.school_id AND d.incident_id=i.id
      WHERE i.school_id=$1 AND i.closed_at IS NULL GROUP BY i.id HAVING count(DISTINCT d.order_id)=3 LIMIT 1) AS incident`,[school,main])).rows[0];
  check(row.main && row.blocked && row.incident && await runAccount(row.main),"Missing scenarios. Start a fresh namespace");
  console.log("Node",process.version,"· test DB",schema,"· pending migrations 0 · accounts and SQL Basics ready");
  console.log("Loopback only · payments fixture · model fixture simulation · keys absent · 15 Jan 2027 12:00 IST");
  console.log("Learner",origin+"/demo?run="+row.main,"\nStaff",origin+"/demo",
    "\nPre-staged denial",origin+"/ops/cases/"+row.blocked,"\nPre-staged incident",origin+"/ops/incidents/"+row.incident);
  return {schema,origin,main:row.main as string,blocked:row.blocked as string,incident:row.incident as string};
}

async function supervise(schema:string) {
  stage="Start app and worker. Check port 3200 and Next dev lock";
  const options={detached:true,env:{...process.env,NODE_OPTIONS:""}};
  const app=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3200"],{...options,stdio:"inherit"});
  const worker=spawn(process.execPath,["--conditions=react-server","--import","tsx","src/worker/main.ts"],{...options,stdio:["ignore","pipe","inherit"]});
  const children=[app,worker];
  let stopping=false;
  function stop() {
    if(stopping) return;
    stopping=true;
    for(const child of children) if(child.pid && child.exitCode===null && !child.signalCode) {
      try {process.kill(-child.pid,"SIGTERM");} catch { /* already exited */ }
    }
  }
  process.once("SIGTERM",stop);
  process.once("SIGINT",stop);
  const lines=createInterface({input:worker.stdout});
  lines.on("line",line=>{
    console.log(line);
    if(line==="Worker heartbeat | idle | database ready")
      void writeFile(root+"/heartbeat",JSON.stringify({schema,time:Date.now(),pid:worker.pid})).catch(stop);
  });
  await Promise.all(children.map(child=>new Promise<void>(resolve=>{
    child.once("close",()=>{
      if(!stopping) {process.exitCode=1;stop();}
      resolve();
    });
  })));
  await unlink(root+"/heartbeat").catch(()=>{});
}

async function main() {
  check(process.versions.node.startsWith("24."),stage);
  loadEnvConfig(process.cwd(),true);
  check(!process.env.NODE_ENV || process.env.NODE_ENV==="development","Development only");
  Object.assign(process.env,{NODE_ENV:"development",APP_ENV:"test",APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),
    PAYMENTS_MODE:"fixture",MODEL_MODE:"fixture",CLOCK_MODE:"fixture",ENABLE_DEMO_SIGN_IN:"true",ENABLE_DEMO_CONTROLS:"true",
    NEXT_TELEMETRY_DISABLED:"1",LANGCHAIN_TRACING_V2:"false",LANGSMITH_TRACING:"false",LANGSMITH_API_KEY:"",LANGCHAIN_API_KEY:""});
  for(const key of keys) process.env[key]="";
  stage="Validate local .env and TEST_DATABASE_URL";
  const config=getConfig();
  check(config.APP_ENV==="test" && config.MODEL_MODE==="fixture" && config.PAYMENTS_MODE==="fixture" &&
    keys.every(k=>!process.env[k]) && getClock().now().toISOString()==="2027-01-15T06:30:00.000Z","Fixture safety check failed");
  await mkdir(root,{recursive:true,mode:0o700});
  stage="No active run. Run pnpm demo:new";
  const fresh=command==="new";
  const schema=fresh?"demo_"+randomUUID().replaceAll("-",""):await readFile(root+"/active","utf8");
  check(/^demo_[a-f0-9]{32}$/.test(schema),"Invalid demo namespace");
  process.env.PGOPTIONS="-c search_path="+schema;
  stage="Connect to local test DB. Check PostgreSQL and pnpm db:setup";
  const mainId=fresh?"":await readFile(root+"/"+schema+".learner","utf8");
  if(fresh) {
    await clearStaleLockIfSafe();
    check(!(await readdir(root)).includes("lock"),"Demo is currently running (active lock found). Stop demo:start before demo:new");
    await query("CREATE SCHEMA "+schema);
  }
  check((await query("SELECT 1 WHERE current_schema()=$1 AND current_database()=$2",
    [schema,new URL(config.TEST_DATABASE_URL).pathname.slice(1)])).rowCount,"Wrong database or schema");
  check(await presenter(new Headers({host:new URL(origin).host,"x-forwarded-for":"127.0.0.1",origin})),"Demo flags or local host check failed");
  if(fresh || command==="start") {
    await clearStaleLockIfSafe();
    stage="Demo already running. Stop it first or run pnpm demo:doctor to inspect the active run";
    await writeFile(root+"/lock",String(process.pid),{flag:"wx"});
    try {
      const run=await inspect(schema,fresh?await prepare():mainId);
      if(fresh) {
        await writeFile(root+"/"+schema+".learner",run.main);
        await writeFile(root+"/next",run.schema);
        await rename(root+"/next",root+"/active");
      } else await supervise(schema);
    } finally {await unlink(root+"/lock");}
    return;
  }
  const run=await inspect(schema,mainId);
  stage="App unavailable. Run pnpm demo:start";
  for(const path of ["/api/health","/api/ready","/demo?run="+run.main]) {
    const res=await fetch(origin+path,{redirect:"error",signal:AbortSignal.timeout(30000)});
    check(res.ok && (!path.startsWith("/demo") || (await res.text()).includes("value=\"run:"+run.main+"\"")),"Failed "+path.split("?")[0]);
  }
  stage="No current worker heartbeat. Check pnpm demo:start";
  const beat=JSON.parse(await readFile(root+"/heartbeat","utf8"));
  check(beat.schema===schema && Math.abs(Date.now()-beat.time)<10000 && Number.isSafeInteger(beat.pid) && beat.pid>0,stage);
  process.kill(beat.pid,0);
  console.log("PASS · app ready · worker heartbeat current");
  if(command==="smoke") {
    stage="Browser rehearsal. Check Chromium and use a fresh run";
    await (await import("./demo-smoke")).smoke(run);
  }
}
main().catch(error=>{
  console.error("BLOCKED ·",stage,error?.code??error?.name);
  process.exitCode=1;
}).finally(closePool);
