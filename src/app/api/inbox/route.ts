import { api, messages } from "@/server/case-api";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return api(request, s => messages(s));
}
