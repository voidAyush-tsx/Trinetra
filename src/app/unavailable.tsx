import Link from "next/link";

export default function Unavailable({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-14">
      <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
      <p className="mt-4 text-lg text-slate-600">{children}</p>
      <Link className="mt-8 inline-block font-semibold text-teal-800 hover:underline" href="/">← Back to workspaces</Link>
    </section>
  );
}
