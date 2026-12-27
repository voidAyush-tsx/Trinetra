import Link from "next/link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { reviews } from "@/server/ops";
import { localTime } from "@/server/clock";

export default async function Approvals() {
  const s = await viewer();
  if (s?.role!=="manager") notFound();
  const items = await reviews(s);
  return <section className="surface">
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
  </section>;
}
