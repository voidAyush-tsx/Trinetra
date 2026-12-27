import { api, json } from "@/server/case-api";
import { decideReview } from "@/server/reviews";

export async function POST(request: Request, context: RouteContext<"/api/ops/approvals/[id]/decision">) {
  const {id} = await context.params;
  // Exact Origin, SameSite session, JSON and mandatory custom header prevent cross-site form submissions.
  return api(request, async s => {
    const {code,outcome} = await decideReview(s,id,request.headers.get("Idempotency-Key"),await request.json().catch(()=>null));
    return json({outcome},code);
  },"manager");
}
