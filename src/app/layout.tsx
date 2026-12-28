import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getDemoModes } from "@/server/config";
import { getClock, localTime } from "@/server/clock";
import { headers } from "next/headers";
import { viewer } from "@/server/auth-request";
import { demoEnabled } from "@/server/local";
import { Navigation } from "./navigation";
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
    ["Payments", modes.fixturePayments ? "Fixture" : "Razorpay test · read-only"],
    ["Model", modes.fixtureModel ? "Fixture" : "OpenAI configured"],
  ];

  return (
    <html lang="en">
      <body>
        <header className="bg-teal-950 text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 md:gap-x-10 px-4 py-4 sm:px-8">
            <Link href="/" className="flex items-center gap-2 text-xl font-bold sm:text-2xl tracking-tight">
              <svg aria-hidden="true" viewBox="0 0 40 40" className="size-8 sm:size-10" fill="none">
                <path d="M3 22Q20 1 37 22Q20 43 3 22Z" stroke="#ACEDC6" strokeWidth="3.5"/>
                <circle cx="20" cy="22" r="6" fill="currentColor"/>
                <path d="M20 2v5m-9-2 2 4m16-4-2 4" stroke="#ff894a" strokeLinecap="round" strokeWidth="3"/>
              </svg>
              Trinetra
            </Link>
            {account && <Navigation learner={account.role==="learner"} manager={account.role==="manager"}/>}
            <div className="ml-auto flex flex-wrap items-center gap-4 text-sm">
              {!account && <span className="hidden text-sm text-teal-100 sm:block">
                {modes.testEnvironment ? "Test" : "Local"} · Synthetic data
              </span>}
              {account ? (
                <form method="post" action="/auth/sign-out" className="flex items-center gap-4 text-sm">
                  <span className="font-semibold">{account.label}</span>
                  <input type="hidden" name="csrf" value={account.logoutToken} />
                  <button className="font-semibold text-teal-100 hover:underline">Sign out</button>
                </form>
              ) : showPicker && <Link href="/demo" prefetch={false} className="rounded-lg bg-teal-100 px-4 py-2 font-bold text-teal-950">Demo sign-in</Link>}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
          {children}
          <footer className="mt-12 flex flex-wrap items-baseline justify-between gap-4 border-t border-slate-200 pt-5 text-sm text-slate-600">
            <p className="text-xs font-bold uppercase tracking-widest">Support by Team Avid</p>
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
              {account && <div><dt className="sr-only">Environment</dt><dd className="font-semibold">Synthetic data</dd></div>}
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
