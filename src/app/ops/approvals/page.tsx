import Link from "../../loading-link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { queueSequence } from "@/server/staff";
import { Live } from "../../live";
import { reviews } from "@/server/ops";
import { localTime } from "@/server/clock";

export default async function Approvals() {
  const s = await viewer();
  if (s?.role!=="manager") notFound();
  const cursor=await queueSequence(s);
  const all=await reviews(s,undefined,true);
  const items=all.filter(item=>item.status==="pending");
  const history=all.filter(item=>item.status!=="pending");
  return <section className="surface">
    <Live id="queue" sequence={cursor} state="queue"/>
    <Link className="back-link" href="/ops">← School cases</Link>
    <h1 className="my-4 text-3xl font-bold">Review queue</h1>
    <p>Each decision applies to one original purchase. Open a case to check the evidence.</p>
    {!items.length && <p className="mt-6 text-slate-600">No pending requests.</p>}
    <ul className="mt-5 divide-y divide-slate-200">{items.map(item=>
      <li key={item.id} className="py-5">
        <p className="eyebrow">{item.ref} · Policy v{item.policy}</p>
        <Link className="back-link my-2 text-xl" href={`/ops/cases/${item.caseId}`} prefetch={false}>{item.proposal}</Link>
        <p>{item.existingAccess} · Evidence checked {localTime(item.observedAt)} · {item.status}</p>
      </li>)}</ul>
    <h2 className="mt-8 text-xl font-bold">Review history</h2>
    {!history.length && <p className="mt-4 text-slate-600">No previous reviews.</p>}
    {history.reverse().map(item=><article key={item.id} className="mt-4 border-t border-slate-200 pt-4">
      <p className="eyebrow">{item.ref} · {item.status}</p>
      <p className="my-2">{item.proposal}</p>
      <p className="text-sm">Policy v{item.policy} · Evidence checked {localTime(item.observedAt)}</p>
    </article>)}
  </section>;
}
