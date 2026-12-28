"use client";
import { usePathname } from "next/navigation";
import { BookOpen, Briefcase, Inbox, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "./loading-link";
import { cn } from "@/lib/cn";

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
  match: (path: string) => boolean;
};

export function Navigation({ learner, manager }: { learner: boolean; manager: boolean }) {
  const path = usePathname();
  const links: NavItem[] = learner
    ? [
        {
          href: "/learn",
          label: "Courses",
          icon: <BookOpen className="size-4" aria-hidden="true" />,
          match: p => p.startsWith("/learn"),
        },
        {
          href: "/support",
          label: "Support",
          icon: <LifeBuoy className="size-4" aria-hidden="true" />,
          match: p => p.startsWith("/support"),
        },
        {
          href: "/inbox",
          label: "Inbox",
          icon: <Inbox className="size-4" aria-hidden="true" />,
          match: p => p.startsWith("/inbox"),
        },
      ]
    : [
        {
          href: "/ops",
          label: "Cases",
          icon: <Briefcase className="size-4" aria-hidden="true" />,
          match: p =>
            p === "/ops" || p.startsWith("/ops/cases/") || p.startsWith("/ops/incidents/"),
        },
        ...(manager
          ? [
              {
                href: "/ops/approvals",
                label: "Approvals",
                icon: <ShieldCheck className="size-4" aria-hidden="true" />,
                match: (p: string) => p.startsWith("/ops/approvals"),
              },
            ]
          : []),
      ];

  return (
    <nav
      aria-label="School"
      className="order-last flex w-full items-center gap-1 border-t border-white/10 pt-2 sm:order-none sm:w-auto sm:border-t-0 sm:pt-0"
    >
      {links.map(item => {
        const active = item.match(path);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors duration-150",
              active
                ? "bg-white/15 text-teal-100"
                : "text-white/80 hover:bg-white/10 hover:text-white"
            )}
          >
            {item.icon}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
