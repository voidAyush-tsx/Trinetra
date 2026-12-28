import Link from "next/link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { localTime } from "@/server/clock";
import { staffCase } from "@/server/ops";
import { Live } from "../../../live";
import { activity } from "@/server/activity";
import Decision from "../../decision";

export default async function CasePage({params}:PageProps<"/ops/cases/[id]">) {
  const s=await viewer();
  const {id}=await params;
  const c=s && await staffCase(s,id);
  if (!c) notFound();
  const {review:r,handoff:h}=c;
  const {events,receipt,usage,matched,verified}=await activity(s,id,c.sequence);
  const next:Record<string,string>={
    AWAITING_APPROVAL:r?.status==="approved"?"Wait for the worker to recheck the decision.":"A manager must check the proposal.",
    NEEDS_IDENTITY:"Confirm the learner’s signed-in account.", WAITING_PAYMENT:"Wait for the scheduled payment check.",
    VERIFYING:"Wait for independent lesson verification.", NOTICE_PENDING:"Wait for an inbox delivery receipt.",
    CLOSED:"No further action unless the learner replies.", EXPLAINED:"No repair made. Check the explanation if the learner replies.",
  };
  return <section>
    <Live id={id} sequence={c.sequence} state={c.state}/>
    <Link className="back-link" href="/ops">← School cases</Link>
    <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">{c.ref} · {c.orderRef}</h1>
      <span aria-live="polite" className="rounded-lg bg-teal-50 px-4 py-2 font-bold text-teal-900">{c.state.replaceAll("_"," ")}</span>
    </div>
    {h && <aside className="mb-6 rounded-2xl bg-amber-50 p-5 text-amber-950">
      <h2 className="text-xl font-bold capitalize">{h.queue} queue</h2>
      <p className="my-2">Failed checks · {h.failedChecks.join(", ").replaceAll("_"," ")}</p>
      <p>{h.nextAction}</p>
      <p className="mt-2 text-sm">{c.existingAccess} · Evidence {c.evidenceTimes.map(localTime).join(" · ") || "unavailable"}</p>
    </aside>}
    <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-6">
      {matched && <article className="surface">
        <h2 className="text-xl font-bold">At investigation</h2>
        <p className="mt-2">Matched capture · Webhook HTTP 200 · Enrolment job failed</p>
        <p className="mt-2 text-sm">The acknowledgement confirms delivery only. The linked job log confirms failure.</p>
        {verified && <a className="back-link mt-3" href="#proof">View independent lesson check</a>}
      </article>}
      {r && <article className="rounded-2xl border border-teal-100 bg-teal-50/50 p-5">
        <p className="eyebrow">Grant proposal · {r.status}</p>
        <h2 className="my-3 text-xl font-bold">{r.proposal}</h2>
        <p>Policy v{r.policy} · {r.reason.replaceAll("_"," ").toLowerCase()}</p>
        {r.status==="pending" && <Decision key={r.id} id={r.id} version={r.expectedVersion}
          age={r.evidenceAgeSeconds} remaining={r.remainingMs} allowed={r.canDecide}/>}
        {r.status==="approved" && <p className="mt-4">Approved once. The worker must recheck eligibility before granting access.</p>}
      </article>}
      <article className="surface">
        <h2 className="text-xl font-bold">Case activity</h2>
        <ol className="mt-4 border-l-2 border-teal-100">
          {events.map(e=><li key={e.sequence} className="relative mb-6 pl-6 last:mb-0">
            <span aria-hidden className="absolute top-2 -left-[6px] size-[10px] rounded-full bg-teal-800"/>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <strong className="text-teal-800">{e.actor}</strong><time>{localTime(e.at)}</time>
            </div>
            <p className="my-1 font-semibold">{e.title}{e.reason && " · "+e.reason}</p>
            {e.fallback && <p className="text-sm text-amber-900">Model response unavailable or inconsistent. Fallback simulation used.</p>}
            <p className="text-sm text-slate-600">Source · {e.source}</p>
          </li>)}
        </ol>
        {!events.length && <p>No events yet.</p>}
      </article>
      </div>
      <aside className="space-y-6">
        <article id="proof" className="rounded-xl border border-teal-800 bg-white p-6">
          <p className="eyebrow">Policy {c.policy?"v"+c.policy:"unavailable"}</p>
          <h2 className="mt-2 text-xl font-bold">Repair receipt</h2>
          <dl className="facts">
            {[...receipt,["Case state",c.state.replaceAll("_"," ")]].map(([label,value])=>
              <div key={label}><dt>{label}</dt><dd className="capitalize">{value}</dd></div>)}
          </dl>
          <p className="mt-2 text-xs text-slate-600">Case updated {localTime(c.updatedAt)}</p>
        </article>
        <article className="surface">
          {(usage.calls>0 || usage.issues) && <div className="mb-6">
            <h2 className="font-bold">Model activity</h2>
            <p>{usage.calls} requests · {usage.elapsed} ms · {usage.tokens??"No"} reported tokens</p>
            {usage.issues && <p>Fallback simulation · {usage.issues.join(", ").replaceAll("_"," ").toLowerCase()}</p>}
          </div>}
          <h2 className="font-bold">Next action</h2>
          <p className="mt-2">{h?.nextAction??next[c.state]??"Wait for the workflow to finish its checks."}</p>
          <h2 className="mt-6 font-bold">Last safe message</h2>
          <p className="mt-2">{c.lastSafeMessage}</p>
          <a href={`/ops/cases/${id}`} className="back-link mt-6">Refresh case</a>
        </article>
      </aside>
    </div>
  </section>;
}
