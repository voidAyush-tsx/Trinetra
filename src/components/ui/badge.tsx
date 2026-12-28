import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type BadgeTone = "verified" | "active" | "pending" | "warning" | "error" | "neutral";

const toneClasses: Record<BadgeTone, string> = {
  verified: "bg-teal-50 text-teal-950 ring-teal-200",
  active: "bg-sky-50 text-sky-950 ring-sky-200",
  pending: "bg-amber-50 text-amber-950 ring-amber-900/25",
  warning: "bg-amber-100/75 text-amber-950 ring-amber-900/30",
  error: "bg-red-50 text-red-950 ring-red-200",
  neutral: "bg-slate-100 text-slate-800 ring-slate-200",
};

const iconClasses: Record<BadgeTone, string> = {
  verified: "text-teal-800",
  active: "text-sky-700",
  pending: "text-amber-900",
  warning: "text-amber-900",
  error: "text-red-700",
  neutral: "text-slate-600",
};

export function StatusBadge({
  tone = "neutral",
  label,
  icon,
  className,
}: {
  tone?: BadgeTone;
  label: string;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ring-1 ring-inset",
        toneClasses[tone],
        className
      )}
    >
      {icon && <span className={cn("shrink-0", iconClasses[tone])} aria-hidden="true">{icon}</span>}
      <span>{label}</span>
    </span>
  );
}

export function getCaseStateMeta(rawState: string): {
  tone: BadgeTone;
  label: string;
  icon: React.ReactNode;
} {
  const s = rawState.toLowerCase();
  switch (s) {
    case "closed":
      return { tone: "verified", label: "Closed", icon: <CheckCircle2 className="size-3.5" /> };
    case "explained":
      return { tone: "neutral", label: "Explained", icon: <HelpCircle className="size-3.5" /> };
    case "handoff":
      return { tone: "warning", label: "Handoff", icon: <AlertTriangle className="size-3.5" /> };
    case "awaiting_approval":
      return { tone: "pending", label: "Awaiting approval", icon: <ShieldAlert className="size-3.5" /> };
    case "waiting_payment":
      return { tone: "pending", label: "Waiting payment", icon: <Clock className="size-3.5" /> };
    case "needs_identity":
      return { tone: "warning", label: "Needs identity", icon: <AlertTriangle className="size-3.5" /> };
    case "verifying":
    case "notice_pending":
      return { tone: "active", label: s === "verifying" ? "Verifying" : "Notice pending", icon: <ShieldCheck className="size-3.5" /> };
    case "outcome_unknown":
      return { tone: "error", label: "Outcome unknown", icon: <XCircle className="size-3.5" /> };
    case "reopened":
      return { tone: "active", label: "Reopened", icon: <Loader2 className="size-3.5" /> };
    case "open":
    case "identified":
    case "investigating":
    case "ready":
    case "executing":
      return {
        tone: "active",
        label: s[0].toUpperCase() + s.slice(1).replaceAll("_", " "),
        icon: <Clock className="size-3.5" />,
      };
    default:
      return {
        tone: "neutral",
        label: rawState.replaceAll("_", " "),
        icon: <Clock className="size-3.5" />,
      };
  }
}

export function CaseStateBadge({ state, className }: { state: string; className?: string }) {
  const meta = getCaseStateMeta(state);
  return <StatusBadge tone={meta.tone} label={meta.label} icon={meta.icon} className={className} />;
}
