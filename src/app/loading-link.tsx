"use client";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { Loader2 } from "lucide-react";

// Keep HTTP status available until the protected route has checked access.
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      role="status"
      className="fixed bottom-5 left-1/2 z-50 inline-flex -translate-x-1/2 items-center gap-2 rounded-lg bg-teal-950 px-4 py-2.5 text-sm font-semibold text-white shadow-lg ring-1 ring-white/15"
    >
      <Loader2 className="size-4 animate-spin text-teal-100" aria-hidden="true" />
      <span>Loading…</span>
    </span>
  ) : null;
}

export default function LoadingLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <Pending />
    </Link>
  );
}
