import { api,error,json } from "@/server/case-api";
import { queueSequence } from "@/server/staff";

export function GET(request:Request) {
  return api(request,async s=>{
    if (s.role==="learner") return error(403);
    const after=Number(new URL(request.url).searchParams.get("after"));
    if (!Number.isSafeInteger(after) || after<0) return error(422);
    const sequence=await queueSequence(s);
    return json({events:sequence>after?[{sequence}]:[]});
  });
}
