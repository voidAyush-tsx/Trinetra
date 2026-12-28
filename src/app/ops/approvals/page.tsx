import Link from "../../loading-link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, ShieldCheck } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { queueSequence } from "@/server/staff";
import { reviews } from "@/server/ops";
import { localTime } from "@/server/clock";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Live } from "../../live";

function reviewTone(status: string) {
  if (status === "pending") return "pending" as const;
  if (status === "approved" || status === "consumed") return "verified" as const;
  if (status === "stale" || status === "expired") return "warning" as const;
  return "neutral" as const;
}

export default async function Approvals() {
  const s = await viewer();
  if (s?.role !== "manager") notFound();
  const cursor = await queueSequence(s);
  const all = await reviews(s, undefined, true);
  const items = all.filter(item => item.status === "pending");
  const history = all.filter(item => item.status !== "pending").reverse();

  return (
    <div className="space-y-6">
      <Live id="queue" sequence={cursor} state="queue" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumbs items={[{ label: "School cases", href: "/ops" }, { label: "Approvals" }]} />
        <Link className="back-link mb-4 text-xs" href="/ops">
          ← School cases
        </Link>
      </div>

      <div>
        <p className="eyebrow">Manager review · School A</p>
        <h1 className="title mt-1.5">Review queue</h1>
        <p className="mt-1.5 text-sm leading-6 text-slate-600">
          Each decision applies to one original purchase. Open a case to verify current payment evidence before approving.
        </p>
      </div>

      {/* Pending proposals */}
      <section className="surface">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-heading flex items-center gap-2">
            <ShieldCheck className="size-5 text-teal-800" aria-hidden="true" />
            <span>Pending proposals</span>
          </h2>
          <span className="rounded-md bg-amber-50 px-2.5 py-1 font-mono text-xs font-bold text-amber-900 tabular-nums ring-1 ring-inset ring-amber-900/20">
            {items.length} pending
          </span>
        </div>

        {!items.length ? (
          <div className="mt-5">
            <EmptyState
              title="No pending requests"
              description="Restricted course proposals requiring manager approval will appear here."
            />
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-slate-200">
            {items.map(item => {
              const minsLeft = Math.floor(item.remainingMs / 60000);
              const secsLeft = Math.floor((item.remainingMs % 60000) / 1000);
              return (
                <li key={item.id} className="py-5 first:pt-2 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono-ref text-slate-600">{item.ref}</span>
                        <StatusBadge tone="pending" label="Pending" />
                        <span className="text-xs font-semibold text-teal-800">
                          Policy v{item.policy}
                        </span>
                      </div>
                      <Link
                        className="back-link mt-2 text-lg font-bold"
                        href={`/ops/cases/${item.caseId}`}
                        prefetch={false}
                      >
                        {item.proposal}
                      </Link>
                      <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                        {item.existingAccess} · Evidence checked {localTime(item.observedAt)} ·{" "}
                        {item.status}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1 font-mono text-xs font-semibold text-amber-900 tabular-nums ring-1 ring-inset ring-amber-900/20">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {minsLeft}:{String(secsLeft).padStart(2, "0")} left
                      </span>
                      <Link
                        href={`/ops/cases/${item.caseId}`}
                        prefetch={false}
                        className="action-secondary min-h-9 px-3 py-1.5 text-xs"
                      >
                        <span>Inspect &amp; decide</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Read-only Review History */}
      <section className="surface">
        <h2 className="section-heading">Review history</h2>
        {!history.length ? (
          <p className="mt-3 text-sm text-slate-600">No previous reviews.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200">
            {history.map(item => (
              <article key={item.id} className="py-4 first:pt-2 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono-ref text-slate-600">{item.ref}</span>
                    <StatusBadge
                      tone={reviewTone(item.status)}
                      label={item.status[0].toUpperCase() + item.status.slice(1)}
                    />
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    Policy v{item.policy} · Evidence checked {localTime(item.observedAt)}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-teal-950">{item.proposal}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
