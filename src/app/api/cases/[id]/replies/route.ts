import { api, replyTo } from "@/server/case-api";

export const runtime = "nodejs";

export async function POST(request: Request, context: RouteContext<"/api/cases/[id]/replies">) {
  const { id } = await context.params;
  return api(request, s => replyTo(request,s,id));
}
