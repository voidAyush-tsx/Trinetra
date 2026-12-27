import {query} from "@/server/db";
import Link from "../loading-link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { getClock } from "@/server/clock";
import { staffRecords } from "@/server/staff";
import Unavailable from "../unavailable";
import { Live } from "../live";

const filters=["open","awaiting_approval","handoff","closed"];
function age(created:Date) {
  const m=Math.max(0,Math.floor((+getClock().now()- +created)/60000));
  return m<1?"Just opened":m<60?m+" min":m<1440?Math.floor(m/60)+" hr":Math.floor(m/1440)+" d";
}
export default async function Operations({searchParams}:PageProps<"/ops">) {
  const account = await viewer();
  if (!account) return <Unavailable title="Operations">Cases are unavailable until you sign in as staff.</Unavailable>;
  const records = await staffRecords(account);
  if (!records) notFound();
  const groups=await query<{id:string;n:number}>(`SELECT i.id,count(*)::int n FROM incidents i JOIN detections d
    ON d.school_id=i.school_id AND d.incident_id=i.id WHERE i.school_id=$1 AND i.closed_at IS NULL GROUP BY i.id`,[account.schoolId]);
  const {filter}=await searchParams;
  const active=typeof filter==="string" && filters.includes(filter)?filter:"open";
  const rows=records.cases.filter(c=>active==="open"?!["closed","explained"].includes(c.state):
    active==="closed"?["closed","explained"].includes(c.state):active===c.state);
  return <>
    <Live id="queue" state="queue" sequence={records.cases.reduce((n,c)=>n+c.sequence,0)}/>
    <p className="eyebrow">School A · Operations</p>
    <h1 className="title my-2">School cases</h1>
    {groups.rows.map(g=><Link className="surface my-4 block font-bold underline" key={g.id} href={"/ops/incidents/"+g.id}>Grants paused · Review {g.n} affected orders →</Link>)}
    <nav aria-label="Filter cases" className="my-6 flex flex-wrap gap-2">
      {filters.map(f=><Link key={f} prefetch={false} href={"/ops?filter="+f} aria-current={f===active?"page":undefined}
        className={`rounded-lg px-4 py-3 text-sm font-bold ${f===active?"bg-teal-950 text-white":"bg-white text-teal-800 hover:underline"}`}>
        {f[0].toUpperCase()+f.slice(1).replace("_"," ")}</Link>)}
    </nav>
    <section aria-label="Case queue" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="hidden grid-cols-[1fr_2fr_1.5fr_1fr_1fr] gap-4 bg-teal-50 px-6 py-4 text-sm font-semibold md:grid">
        {["Reference","Issue","Status","Owner","Age"].map(label=><span key={label}>{label}</span>)}
      </div>
      <ul className="divide-y divide-slate-200" aria-live="polite">
        {rows.map(c=><li key={c.id}>
          <Link href={"/ops/cases/"+c.id} prefetch={false}
            className="grid grid-cols-2 items-center gap-4 px-6 py-5 text-sm hover:bg-teal-50 focus-visible:outline-offset-[-4px] md:grid-cols-[1fr_2fr_1.5fr_1fr_1fr]">
            <strong className="text-teal-800 underline underline-offset-4">{/^case-\d{1,4}$/.test(c.ref)?c.ref:"case-••"+c.ref.slice(-6)}</strong>
            <span className="font-semibold">{c.issue}{c.agent_mode && <small className="block font-normal text-slate-600">{c.agent_mode}</small>}</span>
            <span className="tag w-fit capitalize">{c.state.replaceAll("_"," ")}</span>
            <span><span className="md:hidden">Owner · </span>{c.owner}</span>
            <span>{age(c.created)}</span>
          </Link>
        </li>)}
      </ul>
      {!rows.length && <p className="p-8" role="status">No cases match this filter.</p>}
    </section>
    {records.proposals && <section className="mt-8">
      <h2 className="mb-2 text-xl font-bold">Proposals</h2>
      <Link className="back-link" href="/ops/approvals">Review queue →</Link>
      {records.proposals.map((p,i)=><p key={i} className="mt-2 text-sm">Archived · {p.action} · Policy v{p.policy_version}</p>)}
    </section>}
  </>;
}
