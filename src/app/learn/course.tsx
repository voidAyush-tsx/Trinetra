import Link from "../loading-link";
import { ArrowRight, CheckCircle2, Clock, Lock, ReceiptText } from "lucide-react";
import { lessonOne, lessonPath } from "@/server/lesson";
import type { ownedCourses } from "@/server/portal";
import { StatusBadge } from "@/components/ui/badge";

export function Locked({ activeCase }: { activeCase?: { id: string; ref: string } }) {
  return (
    <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
      <span
        aria-hidden="true"
        className="grid size-12 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-900/20"
      >
        <Lock className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold text-teal-950">Lesson 1 is locked</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          {activeCase
            ? "The school is actively checking your purchase and course access. You can follow progress on your open request."
            : "Lesson 1 is currently unavailable on your account. Ask the school to check your purchase and course access."}
        </p>
      </div>
      {activeCase ? (
        <Link href={`/support/${activeCase.id}`} className="action shrink-0">
          <span>Follow request</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      ) : (
        <Link href={`/support?course=${lessonOne.courseId}`} className="action shrink-0">
          <span>Report missing access</span>
        </Link>
      )}
    </div>
  );
}

const date = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export function Course({
  allowed,
  order,
  activeCase,
}: {
  allowed: boolean;
  order: Awaited<ReturnType<typeof ownedCourses>>[number];
  activeCase?: { id: string; ref: string };
}) {
  const amount = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: order.currency,
    minimumFractionDigits: 0,
  }).format(order.amount / 100);

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(0,51,50,0.04)]">
        <div className="relative flex min-h-40 items-center overflow-hidden bg-teal-950 p-6 text-white sm:min-h-48 sm:p-8">
          <div className="relative z-10 max-w-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-teal-100">
                Cohort {order.cohort}
              </span>
              {allowed ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-teal-100/20 px-2.5 py-0.5 text-xs font-semibold text-teal-100 ring-1 ring-inset ring-teal-100/30">
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Verified access
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-100 ring-1 ring-inset ring-amber-500/35">
                  <Lock className="size-3.5" aria-hidden="true" />
                  Access unavailable
                </span>
              )}
            </div>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{order.title}</h2>
            <p className="mt-1.5 text-sm text-teal-100/85">
              Lesson 1 · Choose columns with SELECT
            </p>
          </div>

          <svg
            aria-hidden="true"
            viewBox="0 0 320 190"
            className="pointer-events-none absolute right-0 bottom-0 h-full w-[44%] max-w-80 text-teal-100 opacity-90"
          >
            <g fill="none" stroke="currentColor" strokeWidth="1.5">
              {[0, 1, 2, 3, 4].map(i => (
                <path key={i} opacity=".22" d={`M${20 + i * 56} 190V0 M0 ${i * 48}H320`} />
              ))}
              {[104, 72, 40].map(y => (
                <g key={y} transform={`translate(76 ${y})`}>
                  <path d="M0 18v30a62 18 0 0 0 124 0V18" fill="#006B5C" />
                  <ellipse cx="62" cy="18" rx="62" ry="18" fill="#003332" />
                  <circle cx="102" cy="44" r="2.8" fill="#ACEDC6" />
                </g>
              ))}
              <path d="m228 54 16 15-16 15m27 0h24" stroke="#FF894A" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </svg>
        </div>

        <div className="p-6 sm:p-7">
          {allowed ? (
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <span
                aria-hidden="true"
                className="grid size-12 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200"
              >
                <CheckCircle2 className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-teal-950">Lesson 1 is available</h2>
                  <StatusBadge tone="verified" label="Ready to open" />
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  Your access to SQL Basics has been confirmed for this cohort term.
                </p>
                <Link
                  className="back-link mt-2.5 text-xs"
                  href={`/support?course=${order.course}`}
                >
                  Get help with this course
                </Link>
              </div>
              <a href={lessonPath} className="action shrink-0">
                <span>Open Lesson 1 →</span>
              </a>
            </div>
          ) : (
            <Locked activeCase={activeCase} />
          )}
        </div>
      </section>

      <aside className="surface flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ReceiptText className="size-4 text-teal-800" aria-hidden="true" />
            <h2 className="text-base font-bold text-teal-950">Order summary</h2>
          </div>
          <dl className="facts">
            <div>
              <dt>Order</dt>
              <dd className="font-mono text-xs">{order.ref}</dd>
            </div>
            <div>
              <dt>Course fee</dt>
              <dd className="text-base font-bold text-teal-950">{amount}</dd>
            </div>
            <div>
              <dt>Starts</dt>
              <dd>{date.format(order.start)}</dd>
            </div>
            <div>
              <dt>Through</dt>
              <dd>{date.format(new Date(+order.end - 1))}</dd>
            </div>
          </dl>
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Course dates in India Standard Time</span>
        </p>
      </aside>
    </div>
  );
}
