"use client";
import Link from "./loading-link";
import { usePathname } from "next/navigation";

export function Navigation({learner,manager}:{learner:boolean;manager:boolean}) {
  const path=usePathname();
  const links=learner?[["/learn","Courses"],["/support","Support"],["/inbox","Inbox"]]:
    [["/ops","Cases"],...(manager?[["/ops/approvals","Approvals"]]:[])];
  return <nav aria-label="School" className="order-last flex w-full gap-6 text-sm font-semibold sm:order-none sm:w-auto">
    {links.map(([url,label])=><Link key={url} href={url} prefetch={false}
      aria-current={(url==="/ops"?path===url || path.startsWith("/ops/cases/"):path.startsWith(url))?"page":undefined}>
      {label}</Link>)}
  </nav>;
}
