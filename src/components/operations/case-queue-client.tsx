"use client";
import { useMemo, useState } from "react";
import { ArrowUpDown, Search, X } from "lucide-react";
import Link from "@/app/loading-link";
import { CaseStateBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export type QueueRow = {
  id: string;
  ref: string;
  displayRef: string;
  issue: string;
  state: string;
  owner: string;
  ageLabel: string;
  createdMs: number;
  updatedMs: number;
  agentMode: string | null;
};

type SortKey = "updated" | "oldest" | "state";

export function CaseQueueClient({ rows }: { rows: QueueRow[] }) {
  const [queryText, setQueryText] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("updated");

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const list = q
      ? rows.filter(
          r =>
            r.ref.toLowerCase().includes(q) ||
            r.displayRef.toLowerCase().includes(q) ||
            r.issue.toLowerCase().includes(q) ||
            r.owner.toLowerCase().includes(q) ||
            r.state.toLowerCase().replaceAll("_", " ").includes(q)
        )
      : rows;

    return [...list].sort((a, b) => {
      if (sortBy === "oldest") return a.createdMs - b.createdMs;
      if (sortBy === "state") return a.state.localeCompare(b.state) || b.updatedMs - a.updatedMs;
      return b.updatedMs - a.updatedMs;
    });
  }, [rows, queryText, sortBy]);

  return (
    <section
      aria-label="Case queue"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(0,51,50,0.04)]"
    >
      {/* Search & sort toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-ivory-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <label htmlFor="ops-queue-search" className="sr-only">
            Search cases in this view
          </label>
          <input
            id="ops-queue-search"
            type="search"
            value={queryText}
            onChange={e => setQueryText(e.target.value)}
            placeholder="Search reference, issue, or owner…"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-9 text-sm text-teal-950 placeholder:text-slate-500 focus:border-teal-800 focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-teal-950"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ArrowUpDown className="size-3.5 text-slate-500" aria-hidden="true" />
          <label htmlFor="ops-queue-sort" className="font-semibold">
            Sort
          </label>
          <select
            id="ops-queue-sort"
            value={sortBy}
            onChange={e => setSortBy(e.target.value as SortKey)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-950 focus:border-teal-800 focus:outline-none"
          >
            <option value="updated">Recently updated</option>
            <option value="oldest">Oldest first</option>
            <option value="state">Status</option>
          </select>
        </div>
      </div>

      {/* Desktop column headers */}
      <div className="hidden grid-cols-[1.15fr_2fr_1.35fr_1fr_0.85fr] gap-4 border-b border-slate-200 bg-teal-50/70 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-slate-700 md:grid">
        <span>Reference</span>
        <span>Issue</span>
        <span>Status</span>
        <span>Owner</span>
        <span className="text-right">Age</span>
      </div>

      {filtered.length > 0 ? (
        <ul className="divide-y divide-slate-200/90" aria-live="polite">
          {filtered.map(c => (
            <li key={c.id}>
              <Link
                href={"/ops/cases/" + c.id}
                prefetch={false}
                className="group grid grid-cols-1 gap-2.5 px-4 py-4 text-sm transition-colors duration-150 hover:bg-teal-50/45 focus-visible:outline-offset-[-4px] sm:px-6 md:grid-cols-[1.15fr_2fr_1.35fr_1fr_0.85fr] md:items-center md:gap-4"
              >
                <div className="flex items-center justify-between gap-2 md:block">
                  <strong className="font-mono text-sm font-bold text-teal-800 underline decoration-teal-800/35 underline-offset-4 group-hover:text-teal-950 group-hover:decoration-teal-950">
                    {c.displayRef}
                  </strong>
                  <span className="text-xs text-slate-500 tabular-nums md:hidden">
                    {c.ageLabel}
                  </span>
                </div>

                <div className="min-w-0">
                  <span className="font-semibold text-teal-950">{c.issue}</span>
                  {c.agentMode && (
                    <small className="mt-0.5 block text-xs font-normal text-slate-500">
                      {c.agentMode}
                    </small>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 md:block">
                  <CaseStateBadge state={c.state} />
                  <span className="text-xs text-slate-600 md:hidden">Owner · {c.owner}</span>
                </div>

                <span className="hidden text-sm text-slate-700 md:block">{c.owner}</span>
                <span className="hidden text-right text-xs text-slate-500 tabular-nums md:block">
                  {c.ageLabel}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-6" role="status">
          <EmptyState
            title="No cases match this filter"
            description={
              queryText
                ? `No authorized cases in this view matched “${queryText}”.`
                : "No cases match this filter."
            }
          />
        </div>
      )}
    </section>
  );
}
