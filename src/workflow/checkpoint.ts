import {getConfig} from "../server/config";
import "server-only";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getPool,transaction } from "../server/db";

let initialized: Promise<PostgresSaver> | undefined;
let pool: ReturnType<typeof getPool> | undefined;
export function checkpoint(setup=false) {
  if (pool !== getPool()) { pool = getPool(); initialized = undefined; }
  return initialized ??= transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(824615,2)");
    const { rows:[{schema}] } = await client.query("SELECT current_schema() AS schema");
    if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw Error("Missing checkpoint namespace");
    const saver = new PostgresSaver(getPool(),undefined,{schema});
    if(setup || getConfig().APP_ENV!=="staging") await saver.setup();
    return saver;
  }).catch(error => { initialized=undefined; throw error; });
}
