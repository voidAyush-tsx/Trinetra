import Link from "../../loading-link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { fingerprint } from "@/server/adapters/shared";
import { localTime } from "@/server/clock";
import { lessonPath } from "@/server/lesson";
import { requests,restored,description } from "@/server/portal";
import { Live } from "../../live";
import RequestForm from "../request-form";

export default async function Request({params}:PageProps<"/support/[id]">) {
  const s=await viewer();
  const {id}=await params;
  if (!s || s.role!=="learner") notFound();
  const [c]=await requests(s,id);
  if (!c) notFound();
  const verified=c.state==="closed" && await restored(id);
  return <div className="mx-auto max-w-2xl">
    <div className="mb-4 flex justify-between gap-4">
      <Link href="/learn" className="back-link">← My courses</Link>
      <Link href="/inbox" className="back-link" prefetch={false}>View inbox →</Link>
    </div>
    <Live id={id} sequence={c.sequence} state={c.state}/>
    <section className="surface" aria-live="polite">
      <p className="eyebrow">Course access · {c.ref}</p>
      <h1 className="title my-4">{verified?"Your SQL Basics access is back":c.state==="closed"?
        "We couldn’t confirm access again.":description(c.state,c.reason,c.release)}</h1>
      <p className="text-sm text-slate-600">Request received {localTime(c.opened)}</p>
      {verified && <><p className="mt-4">We checked that Lesson 1 opens on your account. Your confirmation is in your inbox.</p>
        <a className="action mt-6" href={lessonPath}>Open Lesson 1 →</a></>}
    </section>
    <section className="surface mt-6">
      <RequestForm caseId={id} scope={fingerprint(s.accountId)}/>
    </section>
  </div>;
}
