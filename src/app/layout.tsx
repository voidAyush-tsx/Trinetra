import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { headers } from "next/headers";
import { LogOut, Shield, User } from "lucide-react";
import { getDemoModes } from "@/server/config";
import { getClock, localTime } from "@/server/clock";
import { viewer } from "@/server/auth-request";
import { demoEnabled } from "@/server/local";
import { TrinetraMark } from "@/components/ui/brand";
import { Navigation } from "./navigation";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Trinetra · Learner Access & Support",
    template: "%s · Trinetra",
  },
  description:
    "Intelligent learner-support and verified access recovery for coaching schools — by Team Avid.",
};

const roleLabel: Record<string, string> = {
  learner: "Learner",
  operator: "Operator",
  manager: "Manager",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const modes = getDemoModes();
  const account = await viewer();
  const showPicker = demoEnabled(await headers());
  const isStaff = account?.role === "operator" || account?.role === "manager";
  const showTechnicalModes = !account || isStaff;
  const settings = [
    ...(modes.fixedClock ? [["Demo time", localTime(getClock().now())]] : []),
    ...(showTechnicalModes
      ? [
          ["Payments", modes.fixturePayments ? "Fixture" : "Razorpay test · read-only"],
          ["Model", modes.fixtureModel ? "Fixture" : "OpenAI configured"],
        ]
      : []),
  ];

  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <header className="relative z-40 border-b border-white/10 bg-teal-950 text-white shadow-xs">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:gap-x-8 lg:px-8">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white transition-opacity hover:opacity-90 sm:text-xl"
            >
              <TrinetraMark className="size-8 sm:size-9" />
              <span>Trinetra</span>
            </Link>

            {account && (
              <Navigation
                learner={account.role === "learner"}
                manager={account.role === "manager"}
              />
            )}

            <div className="ml-auto flex items-center gap-3 text-sm">
              {!account && (
                <span className="hidden items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-teal-100 sm:inline-flex">
                  <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  {modes.testEnvironment ? "Test" : "Local"} · Synthetic data
                </span>
              )}
              {account ? (
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-teal-100">
                    {isStaff ? (
                      <Shield className="size-3.5 text-amber-500" aria-hidden="true" />
                    ) : (
                      <User className="size-3.5 text-teal-100" aria-hidden="true" />
                    )}
                    <span className="hidden text-white/75 sm:inline">{roleLabel[account.role]}</span>
                    <span className="hidden text-white/40 sm:inline" aria-hidden="true">·</span>
                    <span className="max-w-[10rem] truncate font-semibold text-white">
                      {account.label}
                    </span>
                  </span>
                  <form method="post" action="/auth/sign-out">
                    <input type="hidden" name="csrf" value={account.logoutToken} />
                    <button
                      type="submit"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-teal-100 transition-colors hover:bg-white/10 hover:text-white sm:text-sm"
                    >
                      <LogOut className="size-3.5" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </form>
                </div>
              ) : (
                showPicker && (
                  <Link
                    href="/demo"
                    prefetch={false}
                    className="inline-flex min-h-9 items-center rounded-lg bg-teal-100 px-3.5 py-1.5 text-xs font-bold text-teal-950 transition-colors hover:bg-white sm:px-4 sm:text-sm"
                  >
                    Demo sign-in
                  </Link>
                )
              )}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-8 lg:py-10"
        >
          {children}
        </main>

        <footer className="mt-auto border-t border-slate-200/90 bg-ivory-100/60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 text-xs text-slate-600 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-bold uppercase tracking-[0.12em] text-teal-950">
                Support by Team Avid
              </p>
              {account && (
                <span className="inline-flex items-center gap-1.5 rounded bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
                  Synthetic data
                </span>
              )}
            </div>
            <dl className="flex flex-wrap items-center gap-x-5 gap-y-1">
              {settings.map(([key, value]) => (
                <div key={key} className="flex items-baseline gap-1.5">
                  <dt className="text-slate-500">{key}</dt>
                  <dd className="font-semibold text-teal-950 tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </footer>
      </body>
    </html>
  );
}
