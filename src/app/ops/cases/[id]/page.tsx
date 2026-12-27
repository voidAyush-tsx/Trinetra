import Link from "next/link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { localTime } from "@/server/clock";
import { staffCase } from "@/server/ops";
import Decision from "../../decision";

export default async function CasePage({params}:PageProps<"/ops/cases/[id]">) {
  const s=await viewer();
  const {id}=await params;
  const c=s && await staffCase(s,id);
  if (!c) notFound();
  const {review:r,handoff:h}=c;
  return <section className="surface">
    <Link className="back-link" href="/ops">← School cases</Link>
    <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">{c.ref} · {c.orderRef}</h1>
      <span className="rounded-full bg-teal-50 px-4 py-2 font-bold text-teal-900">{c.state.replaceAll("_"," ")}</span>
    </div>
    {h && <aside className="mb-6 rounded-2xl bg-amber-50 p-5 text-amber-950">
      <h2 className="text-xl font-bold capitalize">{h.queue} queue</h2>
      <p className="my-2">Failed checks · {h.failedChecks.join(", ").replaceAll("_"," ")}</p>
      <p>{h.nextAction}</p>
    </aside>}
    <div className="grid gap-8 md:grid-cols-2">
      {r && <article className="rounded-2xl border border-teal-100 bg-teal-50/50 p-5">
        <p className="eyebrow">Grant proposal · {r.status}</p>
        <h2 className="my-3 text-xl font-bold">{r.proposal}</h2>
        <p>Policy v{r.policy} · {r.reason.replaceAll("_"," ").toLowerCase()}</p>
        {r.status==="pending" && <Decision key={r.id} id={r.id} version={r.expectedVersion}
          age={r.evidenceAgeSeconds} remaining={r.remainingMs} allowed={r.canDecide}/>}
        {r.status==="approved" && <p className="mt-4">Approved once. The worker must recheck eligibility before granting access.</p>}
      </article>}
      <article>
        <h2 className="text-xl font-bold">Case record</h2>
        <dl className="mt-3 space-y-4">
          {[
            ["Access",c.existingAccess],["Policy",c.policy ? "v"+c.policy : "Unavailable"],
            ["Operations",c.operations.join(", ") || "None recorded"],
            ["Evidence times",c.evidenceTimes.map(localTime).join(" · ") || "No observations"],
            ["Last safe message",c.lastSafeMessage],["Case updated",localTime(c.updatedAt)],
          ].map(([label,value])=><div key={label}><dt className="text-sm font-bold text-slate-600">{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <a href={`/ops/cases/${id}`} className="back-link mt-5">Refresh case</a>
      </article>
    </div>
  </section>;
}
