import Link from "../loading-link";
import { lessonOne, lessonPath } from "@/server/lesson";
import type { ownedCourses } from "@/server/portal";

export function Locked() {
  return <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
    <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-orange-50 text-amber-900">
      <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/>
      </svg>
    </span>
    <div className="flex-1"><h2 className="text-xl font-bold">Lesson 1 is locked</h2>
      <p className="mt-1 text-sm text-slate-600">Ask the school to check your access.</p></div>
    <Link href={`/support?course=${lessonOne.courseId}`} className="action">Report missing access</Link>
  </div>;
}

const date=new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
export function Course({allowed,order}:{allowed:boolean;order:Awaited<ReturnType<typeof ownedCourses>>[number]}) {
  const amount=new Intl.NumberFormat("en-IN",{style:"currency",currency:order.currency,minimumFractionDigits:0}).format(order.amount/100);
  return <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="relative flex min-h-36 sm:min-h-48 items-center overflow-hidden bg-teal-950 p-6 text-white sm:p-8">
        <div className="relative z-10">
          <p className="eyebrow text-teal-100">Cohort {order.cohort}</p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{order.title}</h2>
        </div>
        <svg aria-hidden viewBox="0 0 310 190" className="absolute right-0 w-[42%] max-w-80 text-teal-100">
          <g fill="none" stroke="currentColor" strokeWidth="1.6">
            {[0,1,2,3,4].map(i=><path key={i} opacity=".32" d={`M${20+i*52} 190V0 M0 ${i*48}H310`}/>)}
            {[100,70,40].map(y=><g key={y} transform={`translate(72 ${y})`}>
              <path d="M0 20v32a65 20 0 0 0 130 0V20" fill="#006B5C"/>
              <ellipse cx="65" cy="20" rx="65" ry="20" fill="#003332"/>
              <circle cx="108" cy="48" r="3" fill="#ACEDC6"/>
            </g>)}
            <path d="m227 54 17 16-17 16m29 0h25" stroke="#ff894a" strokeWidth="6"/>
          </g>
        </svg>
      </div>
      <div className="p-6 sm:p-8">{allowed?<div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold">Lesson 1 is available</h2>
        <a href={lessonPath} className="action">Open Lesson 1 →</a>
        <Link className="back-link basis-full text-sm" href={`/support?course=${order.course}`}>Get help with this course</Link>
      </div>:<Locked/>}</div>
    </section>
    <aside className="surface">
      <h2 className="text-xl font-bold">Order summary</h2>
      <dl className="facts">
        <div><dt>Order</dt><dd>{order.ref}</dd></div>
        <div><dt>Course fee</dt><dd>{amount}</dd></div>
        <div><dt>Starts</dt><dd>{date.format(order.start)}</dd></div>
        <div><dt>Through</dt><dd>{date.format(new Date(+order.end-1))}</dd></div>
      </dl>
      <p className="mt-2 text-xs text-slate-600">Course dates in India Standard Time</p>
    </aside>
  </div>;
}
