import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getDemoModes } from "@/server/config";
import { getClock, localTime } from "@/server/clock";
import { headers } from "next/headers";
import { viewer } from "@/server/auth-request";
import { demoEnabled } from "@/server/local";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trinetra · Team Avid",
  description: "A local preview of Trinetra for learners and support teams.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const modes = getDemoModes();
  const account = await viewer();
  const showPicker = demoEnabled(await headers());
  const settings = [
    ...(modes.fixedClock ? [["Demo time", localTime(getClock().now())]] : []),
    ["Payments", modes.fixturePayments ? "Fixture" : "Razorpay test configured"],
    ["Model", modes.fixtureModel ? "Fixture" : "OpenAI configured"],
    ["Demo controls", modes.demoControls ? "Configured" : "Off"],
  ];

  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-10">
            <Link href="/" className="flex items-center gap-2 text-2xl font-bold tracking-tight">
              <svg aria-hidden="true" viewBox="0 0 40 40" className="size-10" fill="none">
                <path d="M3 22Q20 1 37 22Q20 43 3 22Z" stroke="#0d716f" strokeWidth="3.5"/>
                <circle cx="20" cy="22" r="6" fill="currentColor"/>
                <path d="M20 2v5m-9-2 2 4m16-4-2 4" stroke="#d48828" strokeLinecap="round" strokeWidth="3"/>
              </svg>
              Trinetra
              <span className="ml-2 hidden border-l border-slate-300 pl-4 text-sm font-medium tracking-normal text-slate-600 sm:inline">Team Avid</span>
            </Link>
            <div className="flex flex-wrap items-center gap-4">
              <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900">
                {modes.testEnvironment ? "Test" : "Local"} · Synthetic data
              </span>
              {account ? (
                <form method="post" action="/auth/sign-out" className="flex items-center gap-4 text-sm">
                  <span className="font-semibold">{account.label}</span>
                  <input type="hidden" name="csrf" value={account.logoutToken} />
                  <button className="cursor-pointer font-bold text-teal-800 hover:underline">Sign out</button>
                </form>
              ) : showPicker && <Link href="/demo" prefetch={false} className="action">Demo sign-in</Link>}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-5 py-9 sm:px-10 sm:py-14">
          {children}
          <footer className="mt-10 flex flex-wrap items-baseline gap-x-8 gap-y-3 border-t border-slate-200 pt-5 text-sm text-slate-600">
            <h2 className="text-xs font-bold uppercase tracking-widest">Configuration</h2>
            <dl className="flex flex-wrap gap-x-7 gap-y-2">
              {settings.map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <dt>{key}</dt><dd className="font-semibold text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
          </footer>
        </main>
      </body>
    </html>
  );
}
