import {api,json,error} from "@/server/case-api";
import {applyFault,presenter} from "@/server/demo-faults";

export async function POST(request:Request,{params}:RouteContext<"/api/demo/runs/[id]/faults">) {
  if(!await presenter(request.headers)) return error(404);
  const {id}=await params;
  return api(request,async s=>await applyFault(s,id,await request.json().catch(()=>null))
    ?json({applied:true}):error(422),"manager");
}
