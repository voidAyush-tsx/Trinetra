import Link from "../loading-link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { fingerprint } from "@/server/adapters/shared";
import { ownedCourses, requests } from "@/server/portal";
import Unavailable from "../unavailable";
import RequestForm from "./request-form";

export default async function Support({searchParams}:PageProps<"/support">) {
  const s=await viewer();
  if (!s) return <Unavailable title="Support">Support is unavailable until you sign in as a learner.</Unavailable>;
  if (s.role!=="learner") notFound();
  const [courses,history,{course}]=await Promise.all([ownedCourses(s),requests(s),searchParams]);
  return <div className="mx-auto max-w-2xl">
    <Link href="/learn" className="back-link">← My courses</Link>
    <section className="surface mt-4">
      <p className="eyebrow">Course support</p>
      <h1 className="title mt-2 mb-6">Report missing access</h1>
      {courses.length?<RequestForm courses={courses.map(({course,title})=>({course,title}))}
        hint={typeof course==="string"?course:undefined} scope={fingerprint(s.accountId)}/>:
        <p>No orders found. Check you’re signed in with the account you used to buy your course.</p>}
    </section>
    {!!history.length && <section className="surface mt-6"><h2 className="text-xl font-bold">Your requests</h2>
      {history.map(c=><Link key={c.id} className="back-link mt-4 block" prefetch={false} href={"/support/"+c.id}>
        View {c.ref} →</Link>)}</section>}
  </div>;
}
