"use client";
import Link,{useLinkStatus} from "next/link";
import type {ComponentProps} from "react";

// Keep HTTP status available until the protected route has checked access.
function Pending() {
  const {pending}=useLinkStatus();
  return pending?<span role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-teal-950 px-4 py-3 text-sm font-semibold text-white">
    Loading…
  </span>:null;
}

export default function LoadingLink({children,...props}:ComponentProps<typeof Link>) {
  return <Link {...props}>{children}<Pending/></Link>;
}
