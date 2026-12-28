import Link from "../../loading-link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, Inbox, MailCheck, ShieldAlert } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { fingerprint } from "@/server/adapters/shared";
import { localTime } from "@/server/clock";
import { lessonPath } from "@/server/lesson";
import { requests, restored, description } from "@/server/portal";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { CaseStateBadge } from "@/components/ui/badge";
import { ResolutionTracker } from "@/components/support/resolution-tracker";
import { VerifiedSealOnce } from "@/components/support/verified-seal-once";
import { Live } from "../../live";
import RequestForm from "../request-form";

function stateGuidance(state: string, verified: boolean): string {
  if (verified) {
    return "We checked that Lesson 1 opens on your account. Your confirmation is in your inbox.";
  }
  switch (state.toLowerCase()) {
    case "open":
    case "reopened":
      return "Your request is queued for automated checks. This page updates automatically.";
    case "identified":
    case "investigating":
    case "waiting_payment":
      return "We are checking your purchase and enrolment records. No action is needed from you right now.";
    case "awaiting_approval":
      return "A school manager needs to review your request before access can be restored. We will update this page and your inbox once reviewed.";
    case "ready":
    case "executing":
    case "verifying":
    case "notice_pending":
      return "We’re checking whether Lesson 1 is available on your account and preparing your confirmation.";
    case "handoff":
      return "Your request is with the school support team. You can reply below if anything changes.";
    case "needs_identity":
      return "Sign in with the account used for your original purchase, or reply below with any helpful context.";
    case "explained":
      return "No repair was required on your account. If you still cannot open Lesson 1, reply below.";
    default:
      return "We’re checking your course access. This page updates automatically.";
  }
}

export default async function Request({ params }: PageProps<"/support/[id]">) {
  const s = await viewer();
  const { id } = await params;
  if (!s || s.role !== "learner") notFound();
  const [c] = await requests(s, id);
  if (!c) notFound();

  const verified = c.state === "closed" && (await restored(id));
  const heading = verified
    ? "Your SQL Basics access is back"
    : c.state === "closed"
      ? "We couldn’t confirm access again."
      : description(c.state, c.reason, c.release);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: "My courses", href: "/learn" },
            { label: "Support", href: "/support" },
            { label: c.ref },
          ]}
        />
        <Link href="/inbox" className="back-link mb-4 text-xs" prefetch={false}>
          <Inbox className="size-3.5" aria-hidden="true" />
          <span>View inbox →</span>
        </Link>
      </div>

      <Live id={id} sequence={c.sequence} state={c.state} />

      <section
        className={`surface ${
          verified
            ? "border-teal-800/40 bg-gradient-to-b from-teal-50/50 to-white"
            : c.state === "awaiting_approval" || c.state === "handoff"
              ? "border-amber-900/25"
              : ""
        }`}
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="eyebrow">Course access · {c.ref}</p>
          <CaseStateBadge state={c.state} />
        </div>

        <div className="mt-4 flex items-start gap-4">
          {verified ? (
            <VerifiedSealOnce caseId={id} />
          ) : c.state === "awaiting_approval" || c.state === "handoff" ? (
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-900/20"
            >
              <ShieldAlert className="size-5" />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200"
            >
              <Clock className="size-5" />
            </span>
          )}

          <div className="min-w-0 flex-1">
            <h1 className="title">{heading}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-700">{stateGuidance(c.state, verified)}</p>
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              Request received {localTime(c.opened)}
            </p>
          </div>
        </div>

        {verified && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-white p-4">
            <a className="action" href={lessonPath}>
              <span>Open Lesson 1 →</span>
            </a>
            <Link href="/inbox" prefetch={false} className="action-secondary">
              <MailCheck className="size-4 text-teal-800" aria-hidden="true" />
              <span>View inbox confirmation</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        <ResolutionTracker state={c.state} verified={verified} />
      </section>

      <section className={verified ? "surface-subtle" : "surface"}>
        {verified && (
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Still seeing a lock?
          </p>
        )}
        <RequestForm caseId={id} scope={fingerprint(s.accountId)} />
      </section>
    </div>
  );
}
