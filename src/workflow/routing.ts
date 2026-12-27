import type { State } from "./state";

// A lease performs one runnable phase. Delayed probes and payment waits
// yield to PostgreSQL rather than holding a graph invocation open.
export function route(s:State) {
  switch (s.status) {
    case "open": case "identified": case "investigating": case "reopened": return "intake";
    case "waiting_payment": return "recheck";
    case "awaiting_approval": return "propose";
    case "ready": return "execute";
    case "verifying": return "verify";
    case "notice_pending": return "notify";
    case "executing": case "outcome_unknown": return "handoff";
    default: return "finish";
  }
}
export function afterPolicy(s:State) {
  if (s.status==="awaiting_approval") return "propose";
  return s.status==="ready" ? "execute" : "finish";
}
