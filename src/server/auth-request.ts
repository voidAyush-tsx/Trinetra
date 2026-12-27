import "server-only";
import {runAccount} from "./demo-faults";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "./config";
import { demoEnabled, localRequest } from "./local";
import {
  accounts, cookieOptions, csrfToken, lifetime, nonceCookie, resolveSession,
  rotateSession, sessionCookie, validCsrf,
} from "./sessions";

export const viewer = cache(async () => {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token || !demoEnabled(await headers())) return null;
  const session = await resolveSession(token);
  return session && { ...session, logoutToken: csrfToken("logout", token) };
});

function reject() {
  return new NextResponse("Request unavailable", { status: 403, headers: { "Cache-Control": "no-store" } });
}

export async function mutateSession(request: NextRequest, intent: "login" | "logout") {
  const login = intent === "login";
  const { APP_ORIGIN } = getConfig();
  if ((login && !demoEnabled(request.headers)) || !localRequest(request.headers, APP_ORIGIN)
      || request.headers.get("origin") !== APP_ORIGIN
      || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return reject();

  const form = await request.formData();
  const previous = request.cookies.get(sessionCookie)?.value;
  const binding = login ? request.cookies.get(nonceCookie)?.value : previous;
  if (!validCsrf(intent, binding, form.get("csrf")) || form.getAll("csrf").length !== 1 ||
      [...form].length !== (login ? 2 : 1)) return reject();
  const slot=form.get("slot");
  const account = login ? accounts.find(a => a.slot === slot) ??
    (typeof slot==="string" && slot.startsWith("run:") ? await runAccount(slot.slice(4)):undefined) : undefined;
  const fresh = login && form.get("slot")==="fresh" && getConfig().CLOCK_MODE==="fixture";
  if (login && !account && !fresh) return reject();

  const token = await rotateSession(previous, fresh?"fresh":account);
  const path = fresh?"/learn":!account ? "/" : account.role === "learner" ? "/learn" : "/ops";
  const response = NextResponse.redirect(new URL(path, APP_ORIGIN), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.cookies.set(sessionCookie, token ?? "", { ...cookieOptions(), maxAge: token ? lifetime : 0 });
  response.cookies.set(nonceCookie, "", { ...cookieOptions(), maxAge: 0 });
  return response;
}
