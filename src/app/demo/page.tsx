import { headers, cookies } from "next/headers";
import { notFound } from "next/navigation";
import { demoEnabled } from "@/server/local";
import { accounts, csrfToken, nonceCookie } from "@/server/sessions";

export default async function Demo() {
  if (!demoEnabled(await headers())) notFound();
  const nonce = (await cookies()).get(nonceCookie)?.value;
  if (!nonce) notFound();
  return (
    <section className="mx-auto max-w-3xl">
      <p className="eyebrow">School A · Local demo</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight">Choose a demo account</h1>
      <p className="mt-3 text-slate-600">
        Sign in as a learner or a staff member. Use a private window to compare two accounts side by side.
      </p>
      <form method="post" action="/auth/sign-in" className="mt-8 grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="csrf" value={csrfToken("login", nonce)} />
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
