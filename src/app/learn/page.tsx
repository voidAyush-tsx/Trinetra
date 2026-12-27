import Link from "next/link";
import { headers } from "next/headers";
import { getConfig } from "@/server/config";
import { handoffReferences, inbox, progress, success } from "@/server/inbox";
import { redirect, notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { lessonOne, probeLesson } from "@/server/lesson";
import Unavailable from "../unavailable";
import { ownedCourses, requests } from "@/server/portal";
import { Live } from "../live";
import { Course } from "./course";

export default async function Learn() {
  const account = await viewer();
  if (!account) return <Unavailable title="Learn">Courses are unavailable until you sign in as a learner.</Unavailable>;
  if (account.role !== "learner") notFound();
  const result = await probeLesson(account, lessonOne);
  if (!result.resourceId) notFound();
  const [messages,handoffs,orders,cases] = await Promise.all([
    inbox(account),handoffReferences(account),ownedCourses(account),requests(account)]);
  const active=cases.find(c=>!["handoff","closed","explained","needs_identity"].includes(c.state));
  async function reply(receipt: string) {
    "use server";
    const subject = await viewer();
    if (!subject || subject.role !== "learner" || (await headers()).get("origin") !== getConfig().APP_ORIGIN) notFound();
    await inbox(subject,receipt);
    redirect("/learn");
  }
  const [prefix,suffix] = success.split("Open Lesson 1");
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">My courses</h1>
      {orders.length?<Course order={orders[0]} allowed={result.reason==="ALLOWED"}/>:
        <p className="surface">There are no courses on this account.</p>}
      {active && <div className="surface mt-6">
        <Live id={active.id} state={active.state} sequence={active.sequence}/>
        <Link href={"/support/"+active.id} className="back-link">Check request {active.ref} →</Link>
      </div>}
      {handoffs.map(ref => (
        <p className="surface mt-6" key={ref}>{progress} Reference <strong>{ref}</strong></p>
      ))}
      {messages.map(message => (
        <section className="surface mt-6" key={message.receipt}>
          <h2 className="text-xl font-bold">Support inbox</h2>
          {message.link ? (
            <form action={reply.bind(null,message.receipt)} className="mt-3">
              <p>{prefix}<Link href={message.link} className="back-link">{'Open Lesson 1'}</Link>{suffix}</p>
              <button className="back-link mt-4" type="submit">Still locked? Reply to support</button>
            </form>
          ) : <p>{message.body}</p>}
        </section>
      ))}
    </>
  );
}
