import Link from "next/link";
import { lessonOne, lessonPath } from "@/server/lesson";

export function Locked() {
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-800">
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="4" y="10" width="16" height="12" rx="3" />
          <path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4" />
        </svg>
      </span>
      <div className="flex-1">
        <h2 className="text-xl font-bold">Lesson 1 is locked</h2>
        <p className="mt-1 text-slate-600">Already paid? Ask support to check your access.</p>
      </div>
      <Link href={`/support?course=${lessonOne.courseId}`} className="action">Report missing access</Link>
    </div>
  );
}

export function Course({ allowed }: { allowed: boolean }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
      <div className="banner p-7 sm:p-10">
        <p className="eyebrow">Cohort C</p>
        <h2 className="mt-3 text-4xl font-bold tracking-tight">SQL Basics</h2>
      </div>
      <div className="p-7 sm:p-10">
        {!allowed && <Locked />}
        <div className={allowed ? "" : "mt-7 border-t border-slate-200 pt-5"}>
          <Link className="back-link" prefetch={false} href={lessonPath}>
            {allowed ? "Open Lesson 1" : "Check Lesson 1 access"} →
          </Link>
        </div>
      </div>
    </section>
  );
}
