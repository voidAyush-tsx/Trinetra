import Link from "../loading-link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { inbox } from "@/server/inbox";
import { requests } from "@/server/portal";
import { Live } from "../live";

export default async function Inbox() {
  const s=await viewer();
  if (!s || s.role!=="learner") notFound();
  const [messages,cases]=await Promise.all([inbox(s),requests(s)]);
  const active=cases.find(c=>!["closed","explained","handoff","needs_identity"].includes(c.state));
  return <div className="mx-auto max-w-2xl">
    <h1 className="title mb-6">Support inbox</h1>
    {active && <Live id={active.id} state={active.state} sequence={active.sequence}/>}
    {!messages.length && <p className="surface">No messages yet. Confirmations will appear here once delivered.</p>}
    {messages.map(m=><article className="surface mb-4" key={m.receipt}>
      <p>{m.link?m.body.replace("Open Lesson 1. ",""):m.body}</p>
      <div className="mt-6 flex flex-wrap items-center gap-6">
        {m.link && <a className="action" href={m.link}>Open Lesson 1 →</a>}
        <Link className="back-link" href={"/support/"+m.caseId}>Reply to support</Link>
      </div>
    </article>)}
    <Link className="back-link mt-6" href="/support">View support requests →</Link>
  </div>;
}
