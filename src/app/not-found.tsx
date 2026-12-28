import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TrinetraMark } from "@/components/ui/brand";

export default function NotFound() {
  return (
    <section className="surface mx-auto max-w-2xl text-center sm:p-10">
      <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-teal-950 text-white">
        <TrinetraMark className="size-7" />
      </div>
      <p className="eyebrow">Page unavailable</p>
      <h1 className="title mt-2">We couldn’t find that page</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-600">
        The link may have expired, or your current account does not have access to this workspace.
      </p>
      <div className="mt-6 flex justify-center">
        <Link href="/" className="action">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to home</span>
        </Link>
      </div>
    </section>
  );
}
