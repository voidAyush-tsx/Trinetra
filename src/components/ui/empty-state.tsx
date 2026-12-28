import { TrinetraMark } from "./brand";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/80 px-6 py-10 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-xl bg-teal-950 text-white">
        <TrinetraMark className="size-7" />
      </div>
      <h2 className="text-base font-bold text-teal-950">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-6 text-slate-600">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
