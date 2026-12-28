import Link from "next/link";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock, MailCheck } from "lucide-react";
import { getConfig } from "@/server/config";
import { handoffReferences, inbox, progress, success } from "@/server/inbox";
import { viewer } from "@/server/auth-request";
import { lessonOne, probeLesson } from "@/server/lesson";
import { ownedCourses, requests } from "@/server/portal";
import { CaseStateBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import Unavailable from "../unavailable";
import { Live } from "../live";
import { Course } from "./course";

export default async function Learn() {
  const account = await viewer();
  if (!account) {
    return (
      <Unavailable title="Learn">
        Courses are unavailable until you sign in as a learner.
      </Unavailable>
    );
  }
  if (account.role !== "learner") notFound();

  const result = await probeLesson(account, lessonOne);
  if (!result.resourceId) notFound();

  const [messages, handoffs, orders, cases] = await Promise.all([
    inbox(account),
    handoffReferences(account),
    ownedCourses(account),
    requests(account),
  ]);
  const active = cases.find(
    c => !["handoff", "closed", "explained", "needs_identity"].includes(c.state)
  );

  async function reply(receipt: string) {
    "use server";
    const subject = await viewer();
    if (
      !subject ||
      subject.role !== "learner" ||
      (await headers()).get("origin") !== getConfig().APP_ORIGIN
    ) {
      notFound();
    }
    await inbox(subject, receipt);
    redirect("/learn");
  }

  const [prefix, suffix] = success.split("Open Lesson 1");

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">Learner portal · School A</p>
        <h1 className="title mt-1.5">My courses</h1>
      </div>

      {orders.length ? (
        <Course
          order={orders[0]}
          allowed={result.reason === "ALLOWED"}
          activeCase={active ? { id: active.id, ref: active.ref } : undefined}
        />
      ) : (
        <EmptyState
          title="No courses on this account"
          description="There are no courses on this account. Check that you are signed in with the account used for your purchase."
        />
      )}

      {active && (
        <section className="surface border-sky-200 bg-sky-50/40">
          <Live id={active.id} state={active.state} sequence={active.sequence} />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Clock className="size-5 shrink-0 text-sky-700" aria-hidden="true" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-teal-950">Support request in progress</p>
                  <CaseStateBadge state={active.state} />
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Reference <span className="mono-ref">{active.ref}</span> — the school is checking your access.
                </p>
              </div>
            </div>
            <Link href={"/support/" + active.id} className="back-link">
              <span>Check request {active.ref} →</span>
            </Link>
          </div>
        </section>
      )}

      {handoffs.map(ref => (
        <div
          key={ref}
          className="surface flex flex-wrap items-center justify-between gap-3 border-amber-900/25 bg-amber-50/60"
        >
          <p className="text-sm text-amber-950">
            {progress} Reference <strong className="font-mono">{ref}</strong>
          </p>
          <Link href="/support" className="back-link text-xs">
            <span>View support requests</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      ))}

      {messages.map(message => (
        <section
          className={`surface ${
            message.link ? "border-teal-200 bg-teal-50/45" : ""
          }`}
          key={message.receipt}
        >
          <div className="flex items-center gap-2">
            {message.link ? (
              <MailCheck className="size-5 text-teal-800" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-5 text-slate-500" aria-hidden="true" />
            )}
            <h2 className="text-lg font-bold text-teal-950">Support inbox</h2>
          </div>
          {message.link ? (
            <form action={reply.bind(null, message.receipt)} className="mt-3 space-y-4">
              <p className="text-sm leading-6 text-slate-700">
                {prefix}
                <Link href={message.link} className="back-link">
                  Open Lesson 1
                </Link>
                {suffix}
              </p>
              <button className="back-link text-xs" type="submit">
                Still locked? Reply to support
              </button>
            </form>
          ) : (
            <p className="mt-3 text-sm leading-6 text-slate-700">{message.body}</p>
          )}
        </section>
      ))}
    </div>
  );
}
