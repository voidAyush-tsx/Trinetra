import {api,json,error} from "@/server/case-api";
import {presenter,startRun} from "@/server/demo-faults";

export async function POST(request:Request) {
  if(!await presenter(request.headers)) return error(404);
  return api(request,async s=>{
    const run=await startRun(s,await request.json().catch(()=>null));
    return run?json(run,201):error(422);
  },"manager");
}
