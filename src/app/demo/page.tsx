import {viewer} from "@/server/auth-request";
import {presenter,runAccount,scenarios} from "@/server/demo-faults";
import Controls from "./controls";
import { headers, cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getConfig } from "@/server/config";
import { demoEnabled } from "@/server/local";
import { accounts, csrfToken, nonceCookie } from "@/server/sessions";

export default async function Demo({searchParams}:PageProps<"/demo">) {
  if (!demoEnabled(await headers())) notFound();
  const nonce = (await cookies()).get(nonceCookie)?.value;
  if (!nonce) notFound();
  const config=getConfig();
  const {run}=await searchParams;
  const account=typeof run==="string"?await runAccount(run):null;
  const show=(await viewer())?.role==="manager" && await presenter(await headers());
  return (
    <section className="mx-auto max-w-3xl">
      <p className="eyebrow">School A · Local synthetic demo</p>
      <h1 className="title mt-4">Choose a demo account</h1>
      <p className="mt-3 text-slate-600">
        Payments · {config.PAYMENTS_MODE==="fixture"?"fixture":"Razorpay test · read-only"} / Model · {config.MODEL_MODE==="fixture"?"fixture simulation":config.LLM_MODEL+" (OpenAI)"}
      </p>
      {show && <Controls scenarios={scenarios.options}/>}
      <form method="post" action="/auth/sign-in" className="mt-8 grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="csrf" value={csrfToken("login", nonce)} />
        {account && <button className="action" name="slot" value={"run:"+run}>Open learner {account.label}</button>}
        {config.CLOCK_MODE==="fixture" && <div className="surface sm:col-span-2">
          <h2 className="text-xl font-bold">Locked lesson after payment</h2>
          <p className="my-4">Start with a new learner and a separate SQL Basics order. Earlier runs stay intact.</p>
          <button className="action" name="slot" value="fresh">Start new learner run →</button>
          <p className="mt-4 text-sm text-slate-600">For staff, open /demo in a separate private window and choose operator-A.
            To launch both windows together, run <code>pnpm demo:views</code> locally.</p>
        </div>}
        {accounts.map(account => (
          <button key={account.slot} name="slot" value={account.slot}
            className="flex cursor-pointer items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs hover:border-teal-600">
            <span aria-hidden className="grid size-12 place-items-center rounded-full bg-teal-50 font-bold uppercase text-teal-800">
              {account.role[0]}{account.label.split("-")[1]}
            </span>
            <span className="flex-1">
              <strong className="block text-lg">{account.label}</strong>
              <span className="text-sm text-slate-600">
                {account.role === "learner" ? "My courses" : account.role === "operator" ? "School cases" : "Cases and proposals"}
              </span>
            </span>
            <span aria-hidden className="text-2xl text-teal-800">→</span>
          </button>
        ))}
      </form>
    </section>
  );
}
