import "server-only";
import { getConfig, hosted } from "./config";

const localAddresses = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

export function localRequest(headers: Headers, origin: string) {
  const target = new URL(origin);
  const forwarded = headers.get("x-forwarded-for");
  return ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
    && headers.get("host") === target.host
    && (!headers.has("origin") || headers.get("origin") === target.origin)
    && (!headers.has("x-forwarded-host") || headers.get("x-forwarded-host") === target.host)
    && (!headers.has("x-forwarded-proto") || headers.get("x-forwarded-proto") === target.protocol.slice(0, -1))
    && !headers.has("forwarded")
    && (!headers.has("x-real-ip") || localAddresses.includes(headers.get("x-real-ip")!))
    && forwarded !== null && localAddresses.includes(forwarded);
}

export function demoEnabled(headers: Headers) {
  if (process.env.NODE_ENV !== "development" || hosted(process.env) || process.env.APP_ENV==="staging") return false;
  const env = getConfig();
  // Test mode is the local, fixed-clock launcher. Production builds always fail closed.
  return env.ENABLE_DEMO_SIGN_IN && (env.APP_ENV === "local" || env.CLOCK_MODE === "fixture")
    && localRequest(headers, env.APP_ORIGIN);
}
