import { api, error, json } from "@/server/case-api";
import { reviews } from "@/server/ops";

export async function GET(request: Request) {
  return api(request, async s => s.role==="manager" ? json({approvals:await reviews(s)}) : error(403));
}
