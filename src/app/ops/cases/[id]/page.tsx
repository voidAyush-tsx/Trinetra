import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  FileCheck2,
  RefreshCw,
  ServerCog,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { viewer } from "@/server/auth-request";
import { localTime } from "@/server/clock";
import { staffCase } from "@/server/ops";
import { activity } from "@/server/activity";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { CaseStateBadge, StatusBadge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { Live } from "../../../live";
import Decision from "../../decision";

const AGENT_ACTORS = new Set(["Intake", "Investigator", "Verifier"]);

function formatReceiptValue(label: string, value: string): { text: string; mono: boolean; tone?: "ok" | "warn" } {
  // Never run CSS capitalize on masked hex IDs like grant-••ea60cc94 or receipt-••becbc2cd
  if (value.startsWith("grant-••") || value.startsWith("receipt-••")) {
    return { text: value, mono: true, tone: "ok" };
  }
  if (/^\d+\s*\/\s*\d+$/.test(value)) {
    return { text: value, mono: true, tone: value === "1 / 1" ? "ok" : undefined };
  }
  if (value === "Allowed" || value === "Original term active") {
    return { text: value, mono: false, tone: "ok" };
  }
  if (value.toLowerCase().includes("refund") || value.toLowerCase().includes("disputed")) {
    return { text: value[0].toUpperCase() + value.slice(1), mono: false, tone: "warn" };
  }
  if (label === "Case state") {
    return { text: value, mono: true };
  }
  if (value.length > 0 && value[0] === value[0].toLowerCase()) {
    return { text: value[0].toUpperCase() + value.slice(1), mono: false };
  }
  return { text: value, mono: false };
}

export default async function CasePage({ params }: PageProps<"/ops/cases/[id]">) {
  const s = await viewer();
  const { id } = await params;
  const c = s && (await staffCase(s, id));
  if (!c) notFound();

  const { review: r, handoff: h } = c;
  const { events, receipt, usage, matched, verified } = await activity(s, id, c.sequence);

  const recoveredEvent = events.find(e => e.title.includes("Simulated timeout after commit"));

  const next: Record<string, string> = {
    AWAITING_APPROVAL:
      r?.status === "approved"
        ? "Wait for the worker to recheck the decision."
        : "A manager must check the proposal.",
    NEEDS_IDENTITY: "Confirm the learner’s signed-in account.",
    WAITING_PAYMENT: "Wait for the scheduled payment check.",
    VERIFYING: "Wait for independent lesson verification.",
    NOTICE_PENDING: "Wait for an inbox delivery receipt.",
    CLOSED: "No further action unless the learner replies.",
    EXPLAINED: "No repair made. Check the explanation if the learner replies.",
  };

  return (
    <section className="space-y-6">
      <Live id={id} sequence={c.sequence} state={c.state} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumbs
          items={[
            { label: "School cases", href: "/ops" },
            { label: c.ref },
          ]}
        />
        <Link className="back-link mb-4 text-xs" href="/ops">
          ← School cases
        </Link>
      </div>

      {/* Case header */}
      <header className="surface flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-teal-950 sm:text-3xl">
              {c.ref} · {c.orderRef}
            </h1>
            <CopyButton value={c.ref} label="Copy ref" copiedLabel="Copied" size="xs" />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Last updated {localTime(c.updatedAt)} · Policy {c.policy ? "v" + c.policy : "unavailable"} · {c.existingAccess}
          </p>
        </div>
        <div aria-live="polite">
          <CaseStateBadge state={c.state} className="px-3 py-1.5 text-sm" />
        </div>
      </header>

      {/* Handoff panel */}
      {h && (
        <aside className="rounded-xl border border-amber-900/30 bg-amber-50 p-5 text-amber-950 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-lg bg-amber-900 text-white">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold capitalize text-amber-950">{h.queue} queue</h2>
                <StatusBadge tone="warning" label="Manual handoff" />
              </div>
              <p className="text-sm font-medium text-amber-950">
                Failed checks ·{" "}
                <span className="font-semibold">
                  {h.failedChecks.join(", ").replaceAll("_", " ")}
                </span>
              </p>
              <p className="rounded-lg bg-white/80 px-3.5 py-2.5 text-sm leading-6 text-teal-950 ring-1 ring-inset ring-amber-900/15">
                <strong className="font-semibold">Recommended next action:</strong> {h.nextAction}
              </p>
              <p className="text-xs text-amber-950/80 tabular-nums">
                {c.existingAccess} · Evidence{" "}
                {c.evidenceTimes.map(localTime).join(" · ") || "unavailable"}
              </p>
            </div>
          </div>
        </aside>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        {/* Left column: Investigation summary, Recovery, Proposal, Timeline */}
        <div className="space-y-6">
          {matched && (
            <article className="surface">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-heading">At investigation</h2>
                <StatusBadge
                  tone="verified"
                  label="Correlated evidence"
                  icon={<FileCheck2 className="size-3.5" />}
                />
              </div>

              <p className="mt-3 text-sm font-semibold text-teal-950">
                Matched capture · Webhook HTTP 200 · Enrolment job failed
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">
                    Payment
                  </p>
                  <p className="mt-1 text-sm font-bold text-teal-950">Capture matched</p>
                  <p className="mt-0.5 text-xs text-slate-600">Confirmed against order line</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-ivory-50/70 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Webhook
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-teal-950">HTTP 200</p>
                  <p className="mt-0.5 text-xs text-slate-600">Delivery only — not access proof</p>
                </div>
                <div className="rounded-lg border border-amber-900/25 bg-amber-50/60 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                    Enrolment job
                  </p>
                  <p className="mt-1 text-sm font-bold text-amber-950">Job failed</p>
                  <p className="mt-0.5 text-xs text-amber-950/80">Linked log confirms failure</p>
                </div>
              </div>

              <p className="mt-3 text-xs leading-5 text-slate-600">
                The acknowledgement confirms delivery only. The linked job log confirms failure.
              </p>

              {verified && (
                <a className="back-link mt-4" href="#proof">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  <span>View independent lesson check</span>
                </a>
              )}
            </article>
          )}

          {/* Highlighted Lost-Response Recovery Card */}
          {recoveredEvent && (
            <article className="rounded-xl border border-teal-800/35 bg-teal-50/50 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-teal-800 text-white">
                  <Wrench className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">Idempotent recovery · Zero duplicates</p>
                  <h2 className="mt-1 text-base font-bold text-teal-950">
                    Lost-response recovery confirmed
                  </h2>
                  <p className="mt-1.5 text-sm leading-6 text-slate-700">
                    The grant committed once before the reply went missing. A fresh read matched the existing operation and enrolment with no duplicate created.
                  </p>
                  <ol className="mt-3 grid gap-2 text-xs text-slate-700 sm:grid-cols-3">
                    <li className="rounded-md bg-white px-3 py-2 ring-1 ring-inset ring-teal-200">
                      <strong className="block text-teal-950">1. Commit recorded</strong>
                      Original grant wrote once
                    </li>
                    <li className="rounded-md bg-white px-3 py-2 ring-1 ring-inset ring-teal-200">
                      <strong className="block text-teal-950">2. Timeout simulated</strong>
                      Reply went missing after commit
                    </li>
                    <li className="rounded-md bg-white px-3 py-2 ring-1 ring-inset ring-teal-200">
                      <strong className="block text-teal-950">3. Fresh read matched</strong>
                      Found same grant &amp; enrolment
                    </li>
                  </ol>
                </div>
              </div>
            </article>
          )}

          {/* Manager Grant Proposal */}
          {r && (
            <article
              className={`rounded-xl border p-5 sm:p-6 ${
                r.status === "stale" || r.status === "expired"
                  ? "border-amber-900/30 bg-amber-50/50"
                  : "border-teal-800/30 bg-teal-50/45"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow">Grant proposal · {r.status}</p>
                <StatusBadge
                  tone={
                    r.status === "pending"
                      ? "pending"
                      : r.status === "approved" || r.status === "consumed"
                        ? "verified"
                        : "warning"
                  }
                  label={r.status[0].toUpperCase() + r.status.slice(1)}
                />
              </div>

              <h2 className="mt-2.5 text-xl font-bold text-teal-950">{r.proposal}</h2>
              <p className="mt-1.5 text-sm text-slate-700">
                Policy v{r.policy} · {r.reason.replaceAll("_", " ").toLowerCase()}
              </p>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span>Existing access: <strong className="text-teal-950">{r.existingAccess}</strong></span>
                <span>Observed: <strong className="text-teal-950">{localTime(r.observedAt)}</strong></span>
              </div>

              {r.status === "pending" && (
                <Decision
                  key={r.id}
                  id={r.id}
                  version={r.expectedVersion}
                  age={r.evidenceAgeSeconds}
                  remaining={r.remainingMs}
                  allowed={r.canDecide}
                />
              )}

              {r.status === "approved" && (
                <p className="mt-4 rounded-lg border border-teal-200 bg-white px-3.5 py-2.5 text-sm font-medium text-teal-950">
                  Approved once. The worker must recheck eligibility before granting access.
                </p>
              )}

              {r.status === "stale" && (
                <p className="mt-4 rounded-lg border border-amber-900/25 bg-white px-3.5 py-2.5 text-sm font-medium text-amber-950">
                  Evidence changed before approval completed. The stale decision was refused and no grant was issued.
                </p>
              )}
            </article>
          )}

          {/* Chronological Agent & Service Timeline */}
          <article className="surface">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-heading">Case activity</h2>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Bot className="size-3.5 text-teal-800" aria-hidden="true" />
                  Agent
                </span>
                <span className="inline-flex items-center gap-1">
                  <ServerCog className="size-3.5 text-slate-500" aria-hidden="true" />
                  Service
                </span>
              </div>
            </div>

            {events.length > 0 ? (
              <ol className="mt-5 space-y-5 border-l-2 border-slate-200 pl-5">
                {events.map(e => {
                  const isAgent = AGENT_ACTORS.has(e.actor);
                  const isRecovery = e.title.includes("Simulated timeout after commit");
                  return (
                    <li
                      key={e.sequence}
                      className={`relative ${
                        isRecovery
                          ? "rounded-lg border border-teal-200 bg-teal-50/40 p-3"
                          : ""
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute top-1.5 -left-[27px] size-3 rounded-full ring-4 ring-white ${
                          isAgent ? "bg-teal-800" : "bg-slate-400"
                        }`}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold ${
                            isAgent
                              ? "bg-teal-950 text-teal-100"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {isAgent ? (
                            <Bot className="size-3" aria-hidden="true" />
                          ) : (
                            <ServerCog className="size-3" aria-hidden="true" />
                          )}
                          <span>{e.actor}</span>
                        </span>
                        <time className="text-slate-500 tabular-nums">{localTime(e.at)}</time>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-teal-950">
                        {e.title}
                        {e.reason && (
                          <span className="font-normal text-slate-700"> · {e.reason}</span>
                        )}
                      </p>
                      {e.fallback && (
                        <p className="mt-1 text-xs font-medium text-amber-900">
                          Model response unavailable or inconsistent. Fallback simulation used.
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">Source · {e.source}</p>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-4 text-sm text-slate-600">No events yet.</p>
            )}
          </article>
        </div>

        {/* Right column: Repair receipt, Model activity, Next action */}
        <aside className="space-y-6 lg:sticky lg:top-6">
          <article
            id="proof"
            className="overflow-hidden rounded-xl border border-teal-800/40 bg-white shadow-[0_1px_3px_rgba(0,51,50,0.06)]"
          >
            <div className="border-b border-teal-200/80 bg-teal-950 px-5 py-4 text-white sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-100">
                  Policy {c.policy ? "v" + c.policy : "unavailable"}
                </p>
                {verified ? (
                  <span className="inline-flex items-center gap-1 rounded bg-teal-100/20 px-2 py-0.5 text-xs font-semibold text-teal-100">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-xs font-medium text-white/80">
                    <Clock className="size-3.5" aria-hidden="true" />
                    Record
                  </span>
                )}
              </div>
              <h2 className="mt-1.5 text-lg font-bold tracking-tight">Repair receipt</h2>
            </div>

            <div className="p-5 sm:p-6">
              <dl className="facts mt-0">
                {[...receipt, ["Case state", c.state.replaceAll("_", " ")]].map(([label, value]) => {
                  const formatted = formatReceiptValue(label, value);
                  return (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd
                        className={`${formatted.mono ? "font-mono text-xs" : ""} ${
                          formatted.tone === "ok"
                            ? "text-teal-800"
                            : formatted.tone === "warn"
                              ? "text-amber-900"
                              : "text-teal-950"
                        }`}
                      >
                        {formatted.text}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              <p className="mt-3 text-xs text-slate-500 tabular-nums">
                Case updated {localTime(c.updatedAt)}
              </p>
            </div>
          </article>

          <article className="surface space-y-5">
            {(usage.calls > 0 || usage.issues) && (
              <div className="rounded-lg bg-ivory-50 p-3.5 text-xs ring-1 ring-inset ring-ivory-200">
                <h2 className="flex items-center gap-1.5 font-bold text-teal-950">
                  <Cpu className="size-3.5 text-teal-800" aria-hidden="true" />
                  <span>Model activity</span>
                </h2>
                <p className="mt-1.5 text-slate-700 tabular-nums">
                  {usage.calls} requests · {usage.elapsed} ms · {usage.tokens ?? "No"} reported tokens
                </p>
                {usage.issues && (
                  <p className="mt-1 font-medium text-amber-900">
                    Fallback simulation · {usage.issues.join(", ").replaceAll("_", " ").toLowerCase()}
                  </p>
                )}
              </div>
            )}

            <div>
              <h2 className="text-sm font-bold text-teal-950">Next action</h2>
              <p className="mt-1.5 text-sm leading-6 text-slate-700">
                {h?.nextAction ?? next[c.state] ?? "Wait for the workflow to finish its checks."}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <h2 className="text-sm font-bold text-teal-950">Last safe message</h2>
              <p className="mt-1.5 rounded-lg bg-ivory-50 p-3 text-sm leading-6 text-slate-700 ring-1 ring-inset ring-ivory-200">
                {c.lastSafeMessage}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <a href={`/ops/cases/${id}`} className="back-link text-xs">
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Refresh case</span>
              </a>
            </div>
          </article>
        </aside>
      </div>
    </section>
  );
}
