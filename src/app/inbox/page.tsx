import Link from "../loading-link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock, MailCheck } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { inbox } from "@/server/inbox";
import { localTime } from "@/server/clock";
import { requests } from "@/server/portal";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Live } from "../live";

export default async function Inbox() {
  const s = await viewer();
  if (!s || s.role !== "learner") notFound();
  const [messages, cases] = await Promise.all([inbox(s), requests(s)]);
  const active = cases.find(
    c => !["closed", "explained", "handoff", "needs_identity"].includes(c.state)
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Breadcrumbs items={[{ label: "My courses", href: "/learn" }, { label: "Inbox" }]} />

      <div>
        <p className="eyebrow">Secure notifications</p>
        <h1 className="title mt-1.5">Support inbox</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Verified confirmations and updates from your school appear here once delivered.
        </p>
      </div>

      {active && <Live id={active.id} state={active.state} sequence={active.sequence} />}

      {!messages.length ? (
        <EmptyState
          title="No messages yet"
          description="Confirmations will appear here once delivered."
          action={
            <Link className="action-secondary" href="/support">
              <span>View support requests</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {messages.map(m => (
            <article
              className={`surface ${
                m.link ? "border-teal-800/35 bg-teal-50/35" : ""
              }`}
              key={m.receipt}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  {m.link ? (
                    <StatusBadge
                      tone="verified"
                      label="Access verified"
                      icon={<MailCheck className="size-3.5" />}
                    />
                  ) : (
                    <StatusBadge
                      tone="active"
                      label="Update"
                      icon={<Clock className="size-3.5" />}
                    />
                  )}
                  <span className="mono-ref text-slate-600">{m.caseRef}</span>
                </div>
                <time className="text-xs text-slate-500 tabular-nums">
                  {localTime(m.deliveredAt)}
                </time>
              </div>

              <p className="mt-4 text-sm leading-6 text-teal-950">
                {m.link ? m.body.replace("Open Lesson 1. ", "") : m.body}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-4">
                {m.link && (
                  <a className="action" href={m.link}>
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <span>Open Lesson 1 →</span>
                  </a>
                )}
                <Link className="back-link" href={"/support/" + m.caseId}>
                  <span>Reply to support</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <div>
        <Link className="back-link" href="/support">
          <span>View support requests →</span>
        </Link>
      </div>
    </div>
  );
}
