import Link from "next/link";
import { Lock } from "lucide-react";

export default function Unavailable({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-10">
      <div className="mb-4 grid size-11 place-items-center rounded-lg bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-900/20">
        <Lock className="size-5" aria-hidden="true" />
      </div>
      <h1 className="title">{title}</h1>
      <p className="mt-3 text-base leading-7 text-slate-600">{children}</p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Link className="back-link" href="/">
          ← Back to workspaces
        </Link>
      </div>
    </section>
  );
}
