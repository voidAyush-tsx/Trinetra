"use client";
import { AlertCircle, RefreshCw } from "lucide-react";

export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <section className="surface mx-auto max-w-2xl" role="alert">
      <div className="mb-4 grid size-11 place-items-center rounded-lg bg-red-50 text-red-700 ring-1 ring-inset ring-red-200">
        <AlertCircle className="size-5" aria-hidden="true" />
      </div>
      <h1 className="title">This view couldn’t load</h1>
      <p className="mt-3 mb-6 text-sm leading-6 text-slate-600">
        Check your connection and try loading the latest records. Your saved requests and account state are unaffected.
      </p>
      <button type="button" className="action" onClick={reset}>
        <RefreshCw className="size-4" aria-hidden="true" />
        <span>Try again</span>
      </button>
    </section>
  );
}
