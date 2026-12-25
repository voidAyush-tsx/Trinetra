import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { demoEnabled } from "./server/local";

// Issue a browser-specific login challenge before rendering the sign-in form.
// Authorization happens again inside the page and POST handler.
export function proxy(request: NextRequest) {
  if (!demoEnabled(request.headers)) return new NextResponse("Not found", { status: 404 });
  const response = NextResponse.next();
  if (!request.cookies.has("trinetra_login")) {
    response.cookies.set("trinetra_login", randomBytes(32).toString("base64url"), {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:",
      maxAge: 600, path: "/",
    });
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

export const config = { matcher: "/demo" };
