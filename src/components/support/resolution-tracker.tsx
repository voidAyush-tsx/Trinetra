import { Check, Circle, Clock, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";

type StageStatus = "done" | "current" | "waiting" | "pending";

type Stage = {
  id: string;
  label: string;
  detail: string;
  status: StageStatus;
};

function computeStages(rawState: string, verified: boolean): Stage[] {
  const s = rawState.toLowerCase();

  // Order of progression for standard restoration
  const rank: Record<string, number> = {
    open: 1,
    reopened: 1,
    identified: 2,
    investigating: 2,
    waiting_payment: 2,
    needs_identity: 2,
    awaiting_approval: 3,
    ready: 4,
    executing: 4,
    outcome_unknown: 4,
    verifying: 5,
    notice_pending: 6,
    closed: verified ? 7 : 5,
  };

  const currentRank = rank[s] ?? 2;
  const pausedForHuman = s === "handoff" || s === "awaiting_approval" || s === "needs_identity" || s === "waiting_payment";
  const explained = s === "explained";

  const stepStatus = (stepNum: number): StageStatus => {
    if (explained) {
      if (stepNum <= 3) return "done";
      return "pending";
    }
    if (s === "handoff") {
      if (stepNum <= 2) return "done";
      if (stepNum === 3) return "waiting";
      return "pending";
    }
    if (stepNum < currentRank) return "done";
    if (stepNum === currentRank) return pausedForHuman ? "waiting" : "current";
    return "pending";
  };

  return [
    {
      id: "received",
      label: "Request received",
      detail: "Linked to your signed-in account",
      status: stepStatus(1),
    },
    {
      id: "purchase",
      label: "Checking your purchase",
      detail: s === "waiting_payment" ? "Waiting for payment confirmation" : "Order and payment records",
      status: stepStatus(2),
    },
    {
      id: "access",
      label: "Checking course access",
      detail:
        s === "awaiting_approval"
          ? "Waiting for a school manager to review"
          : s === "handoff"
            ? "Assigned to the school support team"
            : "Enrolment and policy eligibility",
      status: stepStatus(3),
    },
    {
      id: "restore",
      label: "Restoring access",
      detail: "When authorized by school policy",
      status: stepStatus(4),
    },
    {
      id: "verify",
      label: "Verifying Lesson 1",
      detail: "Independent check that Lesson 1 opens",
      status: stepStatus(5),
    },
    {
      id: "confirm",
      label: "Confirmation delivered",
      detail: "Accepted inbox receipt recorded",
      status: verified ? "done" : stepStatus(6),
    },
  ];
}

export function ResolutionTracker({ state, verified }: { state: string; verified: boolean }) {
  const stages = computeStages(state, verified);

  return (
    <div className="mt-6 border-t border-slate-200/80 pt-5">
      <p className="mb-3.5 text-xs font-semibold uppercase tracking-[0.11em] text-slate-500">
        Resolution progress
      </p>
      <ol className="grid gap-3 sm:grid-cols-2">
        {stages.map((stage, idx) => (
          <li
            key={stage.id}
            className={cn(
              "flex items-start gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors",
              stage.status === "done" && "border-teal-200/90 bg-teal-50/45",
              stage.status === "current" && "border-sky-200 bg-sky-50/50",
              stage.status === "waiting" && "border-amber-900/25 bg-amber-50/70",
              stage.status === "pending" && "border-slate-200/70 bg-ivory-50/40 opacity-70"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full",
                stage.status === "done" && "bg-teal-800 text-white",
                stage.status === "current" && "bg-sky-700 text-white",
                stage.status === "waiting" && "bg-amber-900 text-white",
                stage.status === "pending" && "bg-slate-200 text-slate-600"
              )}
            >
              {stage.status === "done" ? (
                <Check className="size-3" strokeWidth={2.75} />
              ) : stage.status === "waiting" ? (
                <ShieldAlert className="size-3" />
              ) : stage.status === "current" ? (
                <Clock className="size-3" />
              ) : (
                <Circle className="size-2.5" />
              )}
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-teal-950">
                <span className="sr-only">Step {idx + 1}: </span>
                {stage.label}
              </p>
              <p className="text-xs leading-5 text-slate-600">{stage.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
