"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send, Shield } from "lucide-react";

type Props = {
  courses?: { course: string; title: string }[];
  hint?: string;
  caseId?: string;
  scope: string;
};

const MAX_LENGTH = 2000;

export default function RequestForm({ courses, hint, caseId, scope }: Props) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const attempt = useRef({ body: "", key: "", busy: false });

  const remaining = MAX_LENGTH - message.length;

  return (
    <form
      className="space-y-5"
      onSubmit={async e => {
        e.preventDefault();
        if (attempt.current.busy || pending || !message.trim()) return;
        const courseHint = new FormData(e.currentTarget).get("course");
        const body = JSON.stringify({ message: message.trim(), ...(!caseId && { courseHint }) });
        const cacheKey = "request-" + scope + "-" + (caseId ?? "new");
        const current = attempt.current;
        let navigating = false;
        current.busy = true;
        setPending(true);
        setError("");
        setSent(false);
        try {
          if (current.body !== body) {
            const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
            const hash = Array.from(new Uint8Array(bytes)).join(".");
            current.key = crypto.randomUUID();
            try {
              const stored = sessionStorage.getItem(cacheKey)?.split(":");
              if (stored?.[0] === hash && stored[1]) current.key = stored[1];
              sessionStorage.setItem(cacheKey, hash + ":" + current.key);
            } catch {
              /* In-memory retry still works with storage disabled. */
            }
            current.body = body;
          }
          const response = await fetch(caseId ? `/api/cases/${caseId}/replies` : "/api/cases", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": current.key,
            },
            body,
            signal: AbortSignal.timeout(15000),
          });
          if (response.status !== 202) {
            setError(
              response.status === 401
                ? "Sign in again before retrying."
                : response.status === 429
                  ? "Please wait a minute and try again."
                  : "We couldn’t send this. Check your details and try again."
            );
            return;
          }
          const accepted = await response.json();
          if (!accepted.caseId) throw Error();
          try {
            sessionStorage.removeItem(cacheKey);
          } catch {}
          if (!caseId) {
            router.replace("/support/" + accepted.caseId);
            navigating = true;
            return;
          }
          current.body = "";
          setMessage("");
          setSent(true);
          router.refresh();
        } catch {
          setError("Delivery unconfirmed. Retry the same text to check without sending twice.");
        } finally {
          if (!navigating) {
            current.busy = false;
            setPending(false);
          }
        }
      }}
    >
      {courses && (
        <label className="block text-sm font-semibold text-teal-950">
          Course
          <select
            className="field"
            name="course"
            disabled={pending}
            required
            defaultValue={
              courses.some(c => c.course === hint)
                ? hint
                : courses.length === 1
                  ? courses[0].course
                  : ""
            }
          >
            <option value="" disabled>
              Choose your course
            </option>
            {courses.map(c => (
              <option key={c.course} value={c.course}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
      )}

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={caseId ? `reply-${caseId}` : "support-message"}
            className="block text-sm font-semibold text-teal-950"
          >
            {caseId ? "Reply to support" : "What happened?"}
          </label>
          <span
            className={`text-xs tabular-nums ${
              remaining < 100 ? "font-semibold text-amber-900" : "text-slate-500"
            }`}
          >
            {message.length.toLocaleString("en-IN")} / {MAX_LENGTH.toLocaleString("en-IN")}
          </span>
        </div>
        <textarea
          id={caseId ? `reply-${caseId}` : "support-message"}
          className="field resize-y leading-6"
          disabled={pending}
          rows={caseId ? 3 : 5}
          required
          maxLength={MAX_LENGTH}
          value={message}
          aria-describedby="safety"
          onChange={e => {
            setMessage(e.target.value);
            setSent(false);
          }}
          placeholder={
            caseId
              ? "Tell us what you see now."
              : "For example, I paid ₹2,499 for SQL Basics yesterday, but Lesson 1 is locked."
          }
        />
      </div>

      <p id="safety" className="flex items-start gap-2 text-xs leading-5 text-slate-600">
        <Shield className="mt-0.5 size-3.5 shrink-0 text-teal-800" aria-hidden="true" />
        <span>Leave out payment details, passwords and one-time codes.</span>
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="action" disabled={pending || !message.trim()}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-4" aria-hidden="true" />
          )}
          <span>{pending ? "Sending…" : caseId ? "Send reply" : "Send request"}</span>
        </button>

        <p
          role="status"
          className={`text-sm font-medium ${
            error ? "text-amber-900" : sent ? "text-teal-800" : "text-slate-600"
          }`}
        >
          {error || (pending ? "Sending securely…" : sent ? "Reply received." : "")}
        </p>
      </div>
    </form>
  );
}
