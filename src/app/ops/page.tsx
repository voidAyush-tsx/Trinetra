import { query } from "@/server/db";
import Link from "../loading-link";
import { notFound } from "next/navigation";
import { ArrowRight, ShieldAlert, ShieldCheck } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { getClock } from "@/server/clock";
import { staffRecords } from "@/server/staff";
import { CaseQueueClient } from "@/components/operations/case-queue-client";
import Unavailable from "../unavailable";
import { Live } from "../live";

const filters = [
  { id: "open", label: "Open" },
  { id: "awaiting_approval", label: "Awaiting approval" },
  { id: "handoff", label: "Handoff" },
  { id: "closed", label: "Closed" },
] as const;

function age(created: Date) {
  const m = Math.max(0, Math.floor((+getClock().now() - +created) / 60000));
  return m < 1
    ? "Just opened"
    : m < 60
      ? m + " min"
      : m < 1440
        ? Math.floor(m / 60) + " hr"
        : Math.floor(m / 1440) + " d";
}

function matchFilter(state: string, filterId: string) {
  if (filterId === "open") return !["closed", "explained"].includes(state);
  if (filterId === "closed") return ["closed", "explained"].includes(state);
  return state === filterId;
}

export default async function Operations({ searchParams }: PageProps<"/ops">) {
  const account = await viewer();
  if (!account) {
    return (
      <Unavailable title="Operations">
        Cases are unavailable until you sign in as staff.
      </Unavailable>
    );
  }
  const records = await staffRecords(account);
  if (!records) notFound();

  const groups = await query<{ id: string; n: number }>(
    `SELECT i.id,count(*)::int n FROM incidents i JOIN detections d
    ON d.school_id=i.school_id AND d.incident_id=i.id WHERE i.school_id=$1 AND i.closed_at IS NULL GROUP BY i.id`,
    [account.schoolId]
  );

  const { filter } = await searchParams;
  const active =
    typeof filter === "string" && filters.some(f => f.id === filter) ? filter : "open";

  const counts = Object.fromEntries(
    filters.map(f => [f.id, records.cases.filter(c => matchFilter(c.state, f.id)).length])
  );

  const rows = records.cases
    .filter(c => matchFilter(c.state, active))
    .map(c => ({
      id: c.id,
      ref: c.ref,
      displayRef: /^case-\d{1,4}$/.test(c.ref) ? c.ref : "case-••" + c.ref.slice(-6),
      issue: c.issue,
      state: c.state,
      owner: c.owner,
      ageLabel: age(c.created),
      createdMs: +c.created,
      updatedMs: +c.updated_at,
      agentMode: c.agent_mode,
    }));

  return (
    <div className="space-y-6">
      <Live
        id="queue"
        state="queue"
        sequence={records.cases.reduce((n, c) => n + c.sequence, 0)}
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">School A · Operations</p>
          <h1 className="title mt-1.5">School cases</h1>
          <p className="mt-1 text-sm text-slate-600">
            Review learner access investigations, evidence timelines, and verified repair receipts.
          </p>
        </div>
        {account.role === "manager" && (
          <Link href="/ops/approvals" className="action-secondary">
            <ShieldCheck className="size-4 text-teal-800" aria-hidden="true" />
            <span>Pending approvals</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Active incident pause alerts */}
      {groups.rows.map(g => (
        <Link
          key={g.id}
          href={"/ops/incidents/" + g.id}
          className="group flex items-center justify-between gap-3 rounded-xl border border-amber-900/30 bg-amber-50 px-4 py-4 text-amber-950 shadow-2xs transition-colors hover:bg-amber-100/75 sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-amber-900 text-white">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                Active group interlock
              </p>
              <p className="text-sm font-bold text-amber-950 underline decoration-amber-900/40 underline-offset-4 group-hover:decoration-amber-950">
                Grants paused · Review {g.n} affected orders →
              </p>
            </div>
          </div>
          <ArrowRight
            className="size-5 shrink-0 text-amber-900 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      ))}

      {/* Filter tabs with authorized counts */}
      <nav aria-label="Filter cases" className="flex flex-wrap gap-2">
        {filters.map(f => {
          const isCurrent = f.id === active;
          return (
            <Link
              key={f.id}
              prefetch={false}
              href={"/ops?filter=" + f.id}
              aria-current={isCurrent ? "page" : undefined}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                isCurrent
                  ? "bg-teal-950 text-white shadow-2xs"
                  : "border border-slate-200 bg-white text-teal-950 hover:border-teal-800 hover:bg-teal-50/50"
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                  isCurrent ? "bg-white/15 text-teal-100" : "bg-slate-100 text-slate-600"
                }`}
              >
                {counts[f.id]}
              </span>
            </Link>
          );
        })}
      </nav>

      <CaseQueueClient rows={rows} />

      {records.proposals && (
        <section className="surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-heading">Proposals</h2>
              <p className="mt-1 text-sm text-slate-600">
                Manager review queue and archived policy proposals for this school.
              </p>
            </div>
            <Link className="back-link" href="/ops/approvals">
              <span>Review queue →</span>
            </Link>
          </div>
          {records.proposals.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200 text-sm">
              {records.proposals.map((p, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="font-medium text-teal-950">
                    Archived · {p.action} · Policy v{p.policy_version}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
