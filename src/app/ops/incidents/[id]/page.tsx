import Link from "next/link";
import {headers} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {viewer} from "@/server/auth-request";
import {localTime} from "@/server/clock";
import {getConfig} from "@/server/config";
import {incident,lift} from "@/server/incidents";

export default async function Incident({params}:PageProps<"/ops/incidents/[id]">) {
  const {id}=await params;
  const s=await viewer();
  const group=s && await incident(s,id);
  if(!group) notFound();
  async function resume(form:FormData) {
    "use server";
    const manager=await viewer();
    if(!manager || (await headers()).get("origin")!==getConfig().APP_ORIGIN ||
      form.get("reviewed")!=="yes" || !await lift(manager,id,form.get("reason"))) notFound();
    redirect("/ops/incidents/"+id);
  }
  return <section className="mx-auto max-w-3xl">
    <Link className="back-link" href="/ops">← School cases</Link>
    <h1 className="title my-4">{group.title} · {group.closed_at?"Pause lifted":"Grants paused"}</h1>
    <p>{group.affected.length} orders · Owner {group.owner} · Job {group.version}</p>
    <p>Opened {localTime(group.opened_at)} {group.closed_at && " · Lifted "+localTime(group.closed_at)}</p>
    <h2 className="mt-6 text-xl font-bold">Captured payment, missing enrolment</h2>
    <ul>{group.affected.map(r=><li className="surface my-4" key={r.id}>
      <Link className="back-link" href={"/ops/cases/"+r.id}>Case ••{r.ref} · {r.owner} →</Link>
      <p>Webhook {r.ack??"unconfirmed"} · Job failed {localTime(r.failed)}</p>
      <p>Evidence checked {localTime(r.checked)}</p>
    </li>)}</ul>
    <p>Each order needs a fresh decision. Lifting the pause will not run repairs.</p>
    {!group.closed_at && s.role==="manager" && <form className="surface mt-4 grid gap-4" action={resume}>
      <label><input type="checkbox" required name="reviewed" value="yes"/> I reviewed these failures</label>
      <label>Reason to resume<input className="block w-full rounded-lg border p-3" name="reason" required minLength={5} maxLength={300}/></label>
      <button className="action">Lift pause</button>
    </form>}
  </section>;
}
