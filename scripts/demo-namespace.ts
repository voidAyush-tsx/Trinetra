import {loadEnvConfig} from "@next/env";
import {randomUUID} from "node:crypto";
import {getConfig} from "../src/server/config";
import {closePool,query} from "../src/server/db";

async function create() {
  loadEnvConfig(process.cwd(),true);
  if(getConfig().APP_ENV!=="test" || getConfig().CLOCK_MODE!=="fixture") throw Error();
  const schema="demo_"+randomUUID().replaceAll("-","");
  await query("CREATE SCHEMA "+schema);
  console.log("Use this environment in both local terminals");
  console.log(`export PGOPTIONS="-c search_path=${schema}" ENABLE_DEMO_CONTROLS=true APP_ENV=test CLOCK_MODE=fixture MODEL_MODE=fixture PAYMENTS_MODE=fixture`);
}
create().catch(()=>{
  console.error("Cannot prepare a disposable namespace. Check the local test database.");
  process.exitCode=1;
}).finally(closePool);
