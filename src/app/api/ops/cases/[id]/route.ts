import { api, error, json } from "@/server/case-api";
import { staffCase } from "@/server/ops";

export async function GET(request: Request, context: RouteContext<"/api/ops/cases/[id]">) {
  const {id} = await context.params;
  return api(request, async s => {
    if (s.role==="learner") return error(403);
    const data = await staffCase(s,id);
    return data ? json(data) : error(404);
  });
}
