import Link from "next/link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { localTime } from "@/server/clock";
import { staffRecords } from "@/server/staff";
import Unavailable from "../unavailable";

export default async function Operations() {
  const account = await viewer();
  if (!account) return <Unavailable title="Operations">Cases are unavailable until you sign in as staff.</Unavailable>;
  const records = await staffRecords(account);
  if (!records) notFound();
  return (
    <section className="surface">
      <p className="eyebrow">Operations · School A</p>
      <h1 className="mt-3 text-3xl font-bold">School cases</h1>
      <ul className="mt-5 divide-y divide-slate-200">
        {records.cases.map(item => (
          <li key={item.ref} className="flex flex-wrap items-center gap-4 py-4">
            <Link className="back-link" href={`/ops/cases/${item.id}`}>{item.ref}</Link>
            {item.agent_mode && <span className="text-sm">{item.agent_mode}</span>}
            <span className="rounded-full bg-teal-50 px-3 py-1 text-teal-900">{item.state}</span>
            <span className="text-sm text-slate-600">{localTime(item.updated_at)}</span>
          </li>
        ))}
      </ul>
      {records.proposals && (
        <>
          <h2 className="mt-8 text-xl font-bold">Proposals</h2>
          <Link className="back-link mt-3" href="/ops/approvals">Review queue →</Link>
          {records.proposals.length === 0 && <p className="mt-2 text-slate-600">No proposals to review.</p>}
          {records.proposals.map((item, i) => (
            <p key={i} className="mt-3">{item.ref} · {item.action} · Policy v{item.policy_version}</p>
          ))}
        </>
      )}
    </section>
  );
}
