import Link from "../loading-link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, FileSearch, ShieldCheck } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { fingerprint } from "@/server/adapters/shared";
import { localTime } from "@/server/clock";
import { ownedCourses, requests } from "@/server/portal";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { CaseStateBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import Unavailable from "../unavailable";
import RequestForm from "./request-form";

export default async function Support({ searchParams }: PageProps<"/support">) {
  const s = await viewer();
  if (!s) {
    return (
      <Unavailable title="Support">
        Support is unavailable until you sign in as a learner.
      </Unavailable>
    );
  }
  if (s.role !== "learner") notFound();

  const [courses, history, { course }] = await Promise.all([
    ownedCourses(s),
    requests(s),
    searchParams,
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Breadcrumbs items={[{ label: "My courses", href: "/learn" }, { label: "Support" }]} />

      <section className="surface">
        <p className="eyebrow">Course support</p>
        <h1 className="title mt-1.5">Report missing access</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Tell us what is locked. We will check your purchase, enrolment, and Lesson 1 access on this account.
        </p>

        <div className="my-5 grid gap-2.5 rounded-lg bg-ivory-50 p-3.5 text-xs text-slate-700 ring-1 ring-inset ring-ivory-200 sm:grid-cols-3">
          <div className="flex items-center gap-2">
            <FileSearch className="size-4 shrink-0 text-teal-800" aria-hidden="true" />
            <span>Check order & payment</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 shrink-0 text-teal-800" aria-hidden="true" />
            <span>Restore if authorized</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-teal-800" aria-hidden="true" />
            <span>Verify Lesson 1 opens</span>
          </div>
        </div>

        {courses.length ? (
          <RequestForm
            courses={courses.map(({ course, title }) => ({ course, title }))}
            hint={typeof course === "string" ? course : undefined}
            scope={fingerprint(s.accountId)}
          />
        ) : (
          <EmptyState
            title="No orders found"
            description="Check you’re signed in with the account you used to buy your course."
          />
        )}
      </section>

      {!!history.length && (
        <section className="surface">
          <h2 className="section-heading">Your requests</h2>
          <ul className="mt-4 divide-y divide-slate-200">
            {history.map(c => (
              <li key={c.id} className="py-3.5 first:pt-0 last:pb-0">
                <Link
                  className="group flex flex-wrap items-center justify-between gap-3 rounded-lg py-1 transition-colors hover:text-teal-800"
                  prefetch={false}
                  href={"/support/" + c.id}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-teal-800 group-hover:underline">
                        View {c.ref}
                      </span>
                      <CaseStateBadge state={c.state} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      Opened {localTime(c.opened)}
                    </p>
                  </div>
                  <ArrowRight
                    className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-800"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
