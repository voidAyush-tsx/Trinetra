"use client";
import { useState } from "react";
import { AlertTriangle, ExternalLink, FlaskConical, Play } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";

const delayed: Record<string, string> = {
  APPROVAL_EXPIRY: "EXPIRE",
  REFUND_WHILE_WAITING: "REFUND",
  DUPLICATE: "DUPLICATE",
};

const scenarioLabels: Record<string, { label: string; summary: string }> = {
  FAILED_JOB: {
    label: "Failed job after payment",
    summary: "Webhook HTTP 200 acknowledged, enrolment job failed.",
  },
  DUPLICATE: {
    label: "Duplicate learner report",
    summary: "Tests idempotent linking without duplicate grants.",
  },
  LOST_RESPONSE: {
    label: "Lost response after grant commit",
    summary: "Simulates a timeout after commit; fresh read reconciles the same grant.",
  },
  BLOCK_LESSON: {
    label: "Persistent lesson denial",
    summary: "Enrolment succeeds, but Lesson 1 remains denied → course admin handoff.",
  },
  PENDING: {
    label: "Pending payment",
    summary: "Payment authorized but not captured → waits before acting.",
  },
  PARTIAL_REFUND: {
    label: "Partial refund recorded",
    summary: "Refund already exists on order → routed to billing handoff.",
  },
  APPROVAL_EXPIRY: {
    label: "Approval expiry",
    summary: "Requires manager review; supports expiring the pending deadline.",
  },
  REFUND_WHILE_WAITING: {
    label: "Refund while waiting for approval",
    summary: "Restricted purchase; inject a refund before approving to trigger a 409 stale refusal.",
  },
  INBOX_DOWN: {
    label: "Inbox delivery unavailable",
    summary: "Lesson verified, but inbox delivery fails → case stays open for staff.",
  },
  THREE_FAILURES: {
    label: "Three-order group pause",
    summary: "Stages three distinct classmates with correlated failures to pause grants.",
  },
};

export default function Controls({ scenarios }: { scenarios: string[] }) {
  const [selected, setSelected] = useState(scenarios[0] ?? "FAILED_JOB");
  const [run, setRun] = useState<{ id: string; scenario: string; learnerPath: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const fault = run && delayed[run.scenario];
  const fullLearnerUrl =
    run && typeof window !== "undefined" ? `${window.location.origin}${run.learnerPath}` : run?.learnerPath ?? "";

  async function post(path: string, body: object) {
    setBusy(true);
    setIsError(false);
    try {
      const res = await fetch("/api/demo/runs" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error();
      if (!path) setRun(await res.json());
      setMessage(
        path
          ? "Simulation applied."
          : "Run ready. Copy the learner link into a separate browser profile or private context."
      );
    } catch {
      setIsError(true);
      setMessage("Unavailable. Check the run and case state before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface mt-6 border-teal-800/30 bg-teal-50/35">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-teal-950 text-teal-100">
            <FlaskConical className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="eyebrow">Local disposable schema · Manager only</p>
            <h2 className="text-lg font-bold text-teal-950">Manager · Synthetic scenarios</h2>
          </div>
        </div>
      </div>

      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={e => {
          e.preventDefault();
          void post("", { scenario: new FormData(e.currentTarget).get("scenario") });
        }}
      >
        <label className="block flex-1 text-sm font-semibold text-teal-950">
          Scenario
          <select
            name="scenario"
            value={selected}
            onChange={e => setSelected(e.target.value)}
            className="field"
          >
            {scenarios.map(s => (
              <option key={s} value={s}>
                {s.toLowerCase().replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy} className="action shrink-0">
          <Play className="size-4" aria-hidden="true" />
          <span>{busy ? "Starting…" : "Start scenario"}</span>
        </button>
      </form>

      {scenarioLabels[selected] && (
        <p className="mt-2.5 text-xs leading-5 text-slate-600">
          <strong className="text-teal-950">{scenarioLabels[selected].label}:</strong>{" "}
          {scenarioLabels[selected].summary}
        </p>
      )}

      {message && (
        <p
          role="status"
          className={`mt-4 rounded-lg px-3.5 py-2.5 text-sm font-medium ${
            isError
              ? "border border-amber-900/25 bg-amber-50 text-amber-950"
              : "border border-teal-200 bg-white text-teal-950"
          }`}
        >
          {message}
        </p>
      )}

      {run && (
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active scenario run
              </p>
              <a className="back-link mt-0.5 break-all" href={run.learnerPath}>
                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Learner link · {run.scenario.replaceAll("_", " ")}</span>
              </a>
            </div>
            <CopyButton value={fullLearnerUrl} label="Copy learner link" copiedLabel="Link copied" />
          </div>

          {fault && message !== "Simulation applied." && (
            <div className="border-t border-slate-200 pt-3">
              <button
                type="button"
                className="action-danger"
                disabled={busy}
                onClick={() => void post("/" + run.id + "/faults", { fault })}
              >
                <AlertTriangle className="size-4" aria-hidden="true" />
                <span>
                  {fault === "DUPLICATE"
                    ? "Repeat after report"
                    : fault === "EXPIRE"
                      ? "Expire pending review"
                      : "Simulate refund during review"}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
