import type { NextRequest } from "next/server";
import { mutateSession } from "@/server/auth-request";

export const runtime = "nodejs";
export function POST(request: NextRequest) {
  return mutateSession(request, "logout");
}
