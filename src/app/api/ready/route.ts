import { checkDatabase } from "@/server/db";

export const runtime = "nodejs";

export async function GET() {
  const ready = await checkDatabase();
  return Response.json({ status: ready ? "ready" : "unavailable" }, {
    status: ready ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
