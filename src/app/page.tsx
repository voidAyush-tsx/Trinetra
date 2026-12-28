import Link from "next/link";
import { headers } from "next/headers";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Inbox,
  LifeBuoy,
  SearchCheck,
  ShieldCheck,
} from "lucide-react";
import { viewer } from "@/server/auth-request";
import { demoEnabled } from "@/server/local";

const signedOutWorkspaces = [
  {
    href: "/learn",
    name: "Learn",
    description: "Open your enrolled courses, check lesson availability, and review order dates.",
    icon: BookOpen,
  },
  {
    href: "/support",
    name: "Support",
    description: "Report missing lesson access and follow verified checks in real time.",
    icon: LifeBuoy,
  },
  {
    href: "/ops",
    name: "Operations",
    description: "Investigate access cases, inspect repair receipts, and review manager approvals.",
    icon: Briefcase,
  },
];

const pillars = [
  {
    icon: SearchCheck,
    title: "Understand the break",
    text: "Bind every report to verified school, order, and payment records.",
  },
  {
    icon: ShieldCheck,
    title: "Resolve safely",
    text: "Apply policy-authorized repairs once, or pause for manager review.",
  },
  {
    icon: CheckCircle2,
    title: "Independently verify",
    text: "Confirm the learner can actually open Lesson 1 before closing.",
  },
];

export default async function Home() {
  const account = await viewer();
  const showDemo = demoEnabled(await headers());

  const learnerDestinations = [
    {
      href: "/learn",
      name: "My courses",
      description: "Open SQL Basics and check Lesson 1 availability.",
      icon: BookOpen,
      primary: true,
    },
    {
      href: "/support",
      name: "Support",
      description: "Report missing access or follow an existing request.",
      icon: LifeBuoy,
      primary: false,
    },
    {
      href: "/inbox",
      name: "Support inbox",
      description: "Read confirmed updates and direct lesson links.",
      icon: Inbox,
      primary: false,
    },
  ];

  const staffDestinations = [
    {
      href: "/ops",
      name: "School cases",
      description: "Triage open cases, inspect evidence timelines, and review handoffs.",
      icon: Briefcase,
      primary: true,
    },
    ...(account?.role === "manager"
      ? [
          {
            href: "/ops/approvals",
            name: "Review queue",
            description: "Approve or decline restricted grant proposals before expiry.",
            icon: ShieldCheck,
            primary: false,
          },
        ]
      : []),
  ];

  const cards = !account
    ? signedOutWorkspaces.map(w => ({ ...w, primary: false }))
    : account.role === "learner"
      ? learnerDestinations
      : staffDestinations;

  return (
    <div className="space-y-8">
      <section className="banner rounded-2xl border border-teal-200/80 px-6 py-8 sm:px-10 sm:py-12">
        <div className="md:max-w-[58%]">
          <p className="eyebrow">
            {account
              ? `Signed in as ${account.label}`
              : "School portal · Verified access recovery"}
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-teal-950 sm:text-4xl">
            Welcome to Trinetra
          </h1>
          <p className="mt-3 max-w-lg text-base leading-7 text-slate-700">
            {account?.role === "learner"
              ? "Open your courses, check Lesson 1 availability, or follow a support request."
              : account
                ? "Investigate learner access issues with correlated evidence, policy checks, and verified receipts."
                : "Open your courses, get help with lesson access, or review cases for your school."}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {account ? (
              <Link
                href={account.role === "learner" ? "/learn" : "/ops"}
                className="action"
              >
                <span>{account.role === "learner" ? "Go to my courses" : "Open case queue"}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              showDemo && (
                <Link href="/demo" prefetch={false} className="action">
                  <span>Open local demo sign-in</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              )
            )}
            {account?.role === "manager" && (
              <Link href="/ops/approvals" className="action-secondary">
                <span>Review approvals</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      <nav
        aria-label="Workspaces"
        className={`grid gap-4 sm:gap-5 ${
          cards.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3"
        }`}
      >
        {cards.map(({ href, name, description, icon: Icon, primary }) => (
          <Link
            key={href}
            href={href}
            className={`group flex flex-col justify-between rounded-xl border bg-white p-5 shadow-[0_1px_2px_rgba(0,51,50,0.04)] transition-all duration-150 hover:border-teal-800 hover:shadow-sm sm:p-6 ${
              primary ? "border-teal-800/40 ring-1 ring-inset ring-teal-800/10" : "border-slate-200"
            }`}
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-lg bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200/80">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <ArrowRight
                  className="size-5 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-teal-800"
                  aria-hidden="true"
                />
              </div>
              <h2 className="text-lg font-bold tracking-tight text-teal-950">{name}</h2>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">{description}</p>
            </div>
          </Link>
        ))}
      </nav>

      {!account && (
        <section
          aria-label="How Trinetra works"
          className="grid gap-4 rounded-xl border border-slate-200 bg-white/80 p-5 sm:p-6 md:grid-cols-3"
        >
          {pillars.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-3">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-ivory-100 text-teal-800">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-teal-950">{title}</h2>
                <p className="mt-1 text-xs leading-5 text-slate-600">{text}</p>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
