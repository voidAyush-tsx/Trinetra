import { headers, cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, Cpu, CreditCard, Info, Shield, Sparkles, User } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { presenter, runAccount, scenarios } from "@/server/demo-faults";
import { getConfig } from "@/server/config";
import { getClock, localTime } from "@/server/clock";
import { demoEnabled } from "@/server/local";
import { accounts, csrfToken, nonceCookie } from "@/server/sessions";
import Controls from "./controls";

export default async function Demo({ searchParams }: PageProps<"/demo">) {
  if (!demoEnabled(await headers())) notFound();
  const nonce = (await cookies()).get(nonceCookie)?.value;
  if (!nonce) notFound();

  const config = getConfig();
  const { run } = await searchParams;
  const account = typeof run === "string" ? await runAccount(run) : null;
  const currentViewer = await viewer();
  const show = currentViewer?.role === "manager" && (await presenter(await headers()));
  const loginCsrf = csrfToken("login", nonce);

  const learners = accounts.filter(a => a.role === "learner");
  const staff = accounts.filter(a => a.role !== "learner");

  return (
    <section className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">School A · Local synthetic demo</p>
          <h1 className="title mt-2">Choose a demo account</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">
            Sign in with a synthetic role on this local machine. Payments and model calls are simulated; database rules, access checks, and inbox delivery run locally.
          </p>
        </div>
      </div>

      {/* Environment & mode bar */}
      <dl className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-3">
        <div className="flex items-center gap-2.5">
          <CreditCard className="size-4 shrink-0 text-teal-800" aria-hidden="true" />
          <div>
            <dt className="text-slate-500">Payments</dt>
            <dd className="font-semibold text-teal-950">
              {config.PAYMENTS_MODE === "fixture" ? "Fixture" : "Razorpay test · read-only"}
            </dd>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Cpu className="size-4 shrink-0 text-teal-800" aria-hidden="true" />
          <div>
            <dt className="text-slate-500">Model</dt>
            <dd className="font-semibold text-teal-950">
              {config.MODEL_MODE === "fixture"
                ? "Fixture simulation"
                : `${config.LLM_MODEL} (OpenAI)`}
            </dd>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Clock className="size-4 shrink-0 text-teal-800" aria-hidden="true" />
          <div>
            <dt className="text-slate-500">
              {config.CLOCK_MODE === "fixture" ? "Fixed clock" : "System clock"}
            </dt>
            <dd className="font-semibold text-teal-950 tabular-nums">
              {localTime(getClock().now())}
            </dd>
          </div>
        </div>
      </dl>

      {/* Active run link sign-in */}
      {account && (
        <form
          method="post"
          action="/auth/sign-in"
          className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border-2 border-teal-800 bg-teal-50/70 p-5 sm:flex-row sm:items-center sm:p-6"
        >
          <input type="hidden" name="csrf" value={loginCsrf} />
          <div>
            <p className="eyebrow">Active scenario learner</p>
            <h2 className="mt-1 text-lg font-bold text-teal-950">{account.label}</h2>
            <p className="mt-1 text-sm text-slate-700">
              Enter this dedicated synthetic learner session for SQL Basics.
            </p>
          </div>
          <button type="submit" className="action shrink-0" name="slot" value={"run:" + run}>
            <span>Open learner {account.label}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </form>
      )}

      {/* Manager-only synthetic scenario controls */}
      {show && <Controls scenarios={scenarios.options} />}

      {/* Main sign-in picker */}
      <form method="post" action="/auth/sign-in" className="mt-6 space-y-6">
        <input type="hidden" name="csrf" value={loginCsrf} />

        {config.CLOCK_MODE === "fixture" && (
          <div className="surface">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="max-w-xl">
                <p className="eyebrow inline-flex items-center gap-1.5">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  Fresh learner run
                </p>
                <h2 className="mt-1.5 text-xl font-bold text-teal-950">
                  Locked lesson after payment
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-slate-600">
                  Start with a new learner and a separate SQL Basics order (₹2,499). Earlier runs stay intact.
                </p>
              </div>
              <button type="submit" className="action shrink-0" name="slot" value="fresh">
                <span>Start new learner run →</span>
              </button>
            </div>
            <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-ivory-50 px-3.5 py-2.5 text-xs leading-5 text-slate-700 ring-1 ring-inset ring-ivory-200">
              <Info className="mt-0.5 size-4 shrink-0 text-teal-800" aria-hidden="true" />
              <p>
                <strong>Separate contexts required:</strong> A normal new tab shares session cookies. Open{" "}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">/demo</code> in a separate browser profile or Playwright context for staff, or run{" "}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">pnpm demo:views</code> locally.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-600">
              <User className="size-4 text-teal-800" aria-hidden="true" />
              <span>Learner accounts</span>
            </h2>
            <div className="grid gap-3">
              {learners.map(acc => (
                <button
                  key={acc.slot}
                  type="submit"
                  name="slot"
                  value={acc.slot}
                  className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition-all duration-150 hover:border-teal-800 hover:bg-teal-50/30"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-11 shrink-0 place-items-center rounded-lg bg-teal-50 font-mono text-sm font-bold uppercase text-teal-800 ring-1 ring-inset ring-teal-200"
                  >
                    L{acc.label.split("-")[1]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-base font-bold text-teal-950">{acc.label}</strong>
                    <span className="text-xs text-slate-600">
                      My courses · Support · Secure inbox
                    </span>
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-800"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-600">
              <Shield className="size-4 text-teal-800" aria-hidden="true" />
              <span>School staff accounts</span>
            </h2>
            <div className="grid gap-3">
              {staff.map(acc => (
                <button
                  key={acc.slot}
                  type="submit"
                  name="slot"
                  value={acc.slot}
                  className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition-all duration-150 hover:border-teal-800 hover:bg-teal-50/30"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-11 shrink-0 place-items-center rounded-lg bg-teal-950 font-mono text-sm font-bold uppercase text-teal-100"
                  >
                    {acc.role[0]}
                    {acc.label.split("-")[1]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-base font-bold text-teal-950">{acc.label}</strong>
                    <span className="text-xs text-slate-600">
                      {acc.role === "operator"
                        ? "School cases · Evidence & incidents"
                        : "Cases · Manager approvals · Fault scenarios"}
                    </span>
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-800"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
