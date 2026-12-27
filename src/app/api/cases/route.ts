import { api, submit } from "@/server/case-api";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return api(request, s => submit(request,s));
}
