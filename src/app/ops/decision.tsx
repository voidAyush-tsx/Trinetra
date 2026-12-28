"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";

type Props = {
  id: string;
  version: number;
  remaining: number;
  allowed: boolean;
  age: number;
};

export default function Decision({ id, version, remaining, allowed, age }: Props) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(Math.floor(remaining / 1000));
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [isConflict, setIsConflict] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const end = performance.now() + remaining;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.floor((end - performance.now()) / 1000));
      setSeconds(left);
      if (!left) {
        clearInterval(timer);
        router.refresh();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [remaining, router]);

  const disabled = !allowed || seconds <= 0 || !!message;
  const elapsedSinceLoad = Math.max(0, Math.floor(remaining / 1000) - seconds);

  return (
    <form
      className="mt-5 rounded-xl border border-teal-200/90 bg-white p-4 sm:p-5"
      onSubmit={async event => {
        event.preventDefault();
        if (disabled || busy.current) return;
        const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        const reason = String(new FormData(event.currentTarget).get("reason")).trim();
        if (!action || !reason) return;
        busy.current = true;
        setSubmitting(true);
        setIsConflict(false);
        setMessage("Checking the current records…");
        try {
          const response = await fetch(`/api/ops/approvals/${id}/decision`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({ action, expectedVersion: version, reason }),
          });
          if (response.status === 409) {
            setIsConflict(true);
            setMessage("The review changed. Refreshing…");
          } else if (response.ok) {
            setMessage("Decision recorded. Refreshing…");
          } else {
            setIsConflict(true);
            setMessage("Decision unavailable. Reload to check the case.");
          }
        } catch {
          setIsConflict(true);
          setMessage("Decision unconfirmed. Reload to check the case.");
        } finally {
          setSubmitting(false);
        }
        router.refresh();
      }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs">
        <span className="text-slate-600 tabular-nums">
          Evidence checked <strong className="text-teal-950">{age + elapsedSinceLoad} seconds ago</strong>
        </span>
        <strong className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2.5 py-1 font-mono text-xs font-bold text-amber-900 tabular-nums ring-1 ring-inset ring-amber-900/20">
          <Clock className="size-3.5" aria-hidden="true" />
          <span>
            {seconds > 0
              ? `Expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
              : "Expired"}
          </span>
        </strong>
      </div>

      <fieldset disabled={disabled} className="space-y-4">
        <label className="block text-sm font-semibold text-teal-950">
          Decision reason
          <input
            name="reason"
            required
            maxLength={500}
            pattern=".*\S.*"
            className="field"
            placeholder="What did you check? Omit private details."
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" value="APPROVE" className="action">
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            )}
            <span>Approve once</span>
          </button>
          <button type="submit" value="DECLINE" className="action-secondary">
            <XCircle className="size-4 text-slate-600" aria-hidden="true" />
            <span>Decline</span>
          </button>
        </div>
      </fieldset>

      {!allowed && !message && seconds > 0 && (
        <p className="mt-3 text-xs text-slate-600">
          Only an authorized school manager can record a decision on this proposal.
        </p>
      )}

      {message && (
        <p
          role="status"
          className={`mt-3 text-sm font-medium ${
            isConflict ? "text-amber-900" : "text-teal-800"
          }`}
        >
          {message}
        </p>
      )}
    </form>
  );
}
