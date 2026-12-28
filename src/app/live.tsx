"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, WifiOff } from "lucide-react";

const TERMINAL_STATES = new Set(["closed", "explained", "handoff", "needs_identity"]);

export function Live({ id, sequence, state }: { id: string; sequence: number; state: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const retryTrigger = useRef<(() => void) | null>(null);

  const refreshView = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);

  useEffect(() => {
    const terminal = TERMINAL_STATES.has(state.toLowerCase());
    if (terminal) {
      // A reply from another context can reopen the case while this view is hidden.
      const revisit = () => {
        if (!document.hidden) refreshView();
      };
      document.addEventListener("visibilitychange", revisit);
      return () => document.removeEventListener("visibilitychange", revisit);
    }

    let cursor = sequence;
    let delay = 1500;
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();

    async function check() {
      if (stopped || document.hidden || running) return;
      running = true;
      try {
        const path = id === "queue" ? "/api/ops/queue" : `/api/cases/${id}/events`;
        const res = await fetch(`${path}?after=${cursor}`, {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if ([401, 403, 404].includes(res.status)) {
          stopped = true;
          refreshView();
          return;
        }
        if (!res.ok) throw Error();
        const { events } = (await res.json()) as { events: { sequence: number }[] };
        if (stopped) return;
        const next = Math.max(cursor, ...events.map(e => e.sequence));
        // Reconstruct from scoped server data. Duplicate sequences never append a second row.
        if (next > cursor) {
          cursor = next;
          refreshView();
        }
        delay = 1500;
        setFailed(false);
      } catch {
        if (!stopped) {
          setFailed(true);
          delay = Math.min(30000, delay * 2);
        }
      } finally {
        running = false;
        setRetrying(false);
        if (!stopped && !document.hidden) timer = setTimeout(check, delay);
      }
    }

    retryTrigger.current = () => {
      clearTimeout(timer);
      setRetrying(true);
      void check();
    };

    function visibility() {
      clearTimeout(timer);
      if (!document.hidden) void check();
    }

    timer = setTimeout(check, delay);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stopped = true;
      retryTrigger.current = null;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [id, sequence, state, refreshView]);

  if (!failed) return null;

  return (
    <div
      role="status"
      className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-900/25 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <div className="flex items-center gap-2.5 font-medium">
        <WifiOff className="size-4 shrink-0 text-amber-900" aria-hidden="true" />
        <span>Updates paused. Reconnecting…</span>
      </div>
      <button
        type="button"
        disabled={retrying}
        onClick={() => retryTrigger.current?.()}
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-900/30 bg-white px-3 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
      >
        <RefreshCw className={`size-3.5 ${retrying ? "animate-spin" : ""}`} aria-hidden="true" />
        <span>Retry now</span>
      </button>
    </div>
  );
}
