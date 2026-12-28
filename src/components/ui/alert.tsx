import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/cn";

export type AlertTone = "info" | "success" | "warning" | "error";

const styles: Record<AlertTone, string> = {
  info: "border-teal-200 bg-teal-50/70 text-teal-950",
  success: "border-teal-200 bg-teal-50 text-teal-950",
  warning: "border-amber-900/25 bg-amber-50 text-amber-950",
  error: "border-red-200 bg-red-50 text-red-950",
};

const icons: Record<AlertTone, React.ReactNode> = {
  info: <Info className="size-5 text-teal-800" />,
  success: <CheckCircle2 className="size-5 text-teal-800" />,
  warning: <AlertTriangle className="size-5 text-amber-900" />,
  error: <AlertCircle className="size-5 text-red-700" />,
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
  role,
}: {
  tone?: AlertTone;
  title?: string;
  children: React.ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  return (
    <div
      role={role}
      className={cn("flex gap-3.5 rounded-xl border p-4 sm:p-5", styles[tone], className)}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {icons[tone]}
      </span>
      <div className="min-w-0 flex-1 space-y-1 text-sm leading-6">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
