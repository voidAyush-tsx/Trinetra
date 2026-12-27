import { api, inspect } from "@/server/case-api";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/cases/[id]/events">) {
  const { id } = await context.params;
  return api(request, s => inspect(s,id,request));
}
