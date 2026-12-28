import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Info, ShieldAlert, ShieldCheck } from "lucide-react";
import { viewer } from "@/server/auth-request";
import { localTime } from "@/server/clock";
import { getConfig } from "@/server/config";
import { incident, lift } from "@/server/incidents";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { StatusBadge } from "@/components/ui/badge";

export default async function Incident({ params }: PageProps<"/ops/incidents/[id]">) {
  const { id } = await params;
  const s = await viewer();
  const group = s && (await incident(s, id));
  if (!group) notFound();

  async function resume(form: FormData) {
    "use server";
    const manager = await viewer();
    if (
      !manager ||
      (await headers()).get("origin") !== getConfig().APP_ORIGIN ||
      form.get("reviewed") !== "yes" ||
      !(await lift(manager, id, form.get("reason")))
    ) {
      notFound();
    }
    redirect("/ops/incidents/" + id);
  }

  const paused = !group.closed_at;

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumbs
          items={[
            { label: "School cases", href: "/ops" },
            { label: "Incident" },
          ]}
        />
        <Link className="back-link mb-4 text-xs" href="/ops">
          ← School cases
        </Link>
      </div>

      {/* Incident header */}
      <header
        className={`surface ${
          paused ? "border-amber-900/30 bg-amber-50/40" : "border-teal-200 bg-teal-50/35"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className={`mt-0.5 grid size-11 shrink-0 place-items-center rounded-xl ${
                paused ? "bg-amber-900 text-white" : "bg-teal-800 text-white"
              }`}
            >
              {paused ? <ShieldAlert className="size-5" /> : <CheckCircle2 className="size-5" />}
            </span>
            <div>
              <p className="eyebrow">Group interlock · School A</p>
              <h1 className="title mt-1">
                {group.title} · {group.closed_at ? "Pause lifted" : "Grants paused"}
              </h1>
              <p className="mt-2 text-sm text-slate-700">
                {group.affected.length} orders · Owner {group.owner} · Job{" "}
                <span className="font-mono text-xs">{group.version}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Opened {localTime(group.opened_at)}
                {group.closed_at && " · Lifted " + localTime(group.closed_at)}
              </p>
            </div>
          </div>
          <StatusBadge
            tone={paused ? "warning" : "verified"}
            label={paused ? "Paused" : "Lifted"}
            className="px-3 py-1.5 text-sm"
          />
        </div>
      </header>

      {/* Group vs individual callout */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <Info className="mt-0.5 size-4 shrink-0 text-teal-800" aria-hidden="true" />
        <p>
          <strong className="text-teal-950">Individual review required:</strong> Each order needs a
          fresh decision. Lifting the pause will not run repairs, and no bulk grant action is
          performed.
        </p>
      </div>

      {/* Affected orders list */}
      <section className="surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-heading">Captured payment, missing enrolment</h2>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 tabular-nums">
            {group.affected.length} isolated cases
          </span>
        </div>

        <ul className="mt-4 divide-y divide-slate-200">
          {group.affected.map(r => (
            <li
              key={r.id}
              className="py-4 first:pt-2 last:pb-0"
            >
              <div className="space-y-1">
                <Link className="back-link text-base" href={"/ops/cases/" + r.id}>
                  <span>
                    Case ••{r.ref} · {r.owner} →
                  </span>
                </Link>
                <p className="text-xs text-slate-600 tabular-nums">
                  Webhook <strong className="text-teal-950">{r.ack ?? "unconfirmed"}</strong> · Job
                  failed {localTime(r.failed)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  Evidence checked {localTime(r.checked)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Manager-only lift pause control */}
      {paused && s.role === "manager" && (
        <form className="surface space-y-4 border-teal-800/35" action={resume}>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-teal-800" aria-hidden="true" />
            <h2 className="section-heading">Manager pause control</h2>
          </div>
          <p className="text-sm text-slate-600">
            Confirm that you reviewed the isolated failures above before lifting the school grant pause.
          </p>
          <label className="flex items-center gap-2.5 text-sm font-medium text-teal-950">
            <input
              type="checkbox"
              required
              name="reviewed"
              value="yes"
              className="size-4 rounded border-slate-300 accent-teal-800"
            />
            <span>I reviewed these failures</span>
          </label>
          <label className="block text-sm font-semibold text-teal-950">
            Reason to resume
            <input
              className="field"
              name="reason"
              required
              minLength={5}
              maxLength={300}
              placeholder="Document what you verified before lifting the pause."
            />
          </label>
          <button type="submit" className="action">
            Lift pause
          </button>
        </form>
      )}
    </section>
  );
}
