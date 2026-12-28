import {begin} from "@/server/telemetry";
export const runtime = "nodejs";

export function GET() {
  const end=begin("health");
  const response=Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  end();
  return response;
}
