"use client";
import { useState } from "react";
import { Check, Copy, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  className,
  size = "sm",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  size?: "xs" | "sm";
}) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("error");
      setTimeout(() => setState("idle"), 2500);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      aria-label={state === "copied" ? copiedLabel : label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white font-semibold text-teal-950 transition-colors duration-150 hover:border-teal-800 hover:bg-teal-50/70",
        size === "xs" ? "px-2 py-1 text-xs" : "min-h-9 px-3 py-1.5 text-xs",
        className
      )}
    >
      {state === "copied" ? (
        <Check className="size-3.5 text-teal-800" aria-hidden="true" />
      ) : state === "error" ? (
        <AlertCircle className="size-3.5 text-amber-900" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5 text-slate-600" aria-hidden="true" />
      )}
      <span aria-live="polite">
        {state === "copied" ? copiedLabel : state === "error" ? "Copy failed" : label}
      </span>
    </button>
  );
}
