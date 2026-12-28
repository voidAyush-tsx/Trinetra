import Link from "next/link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { probeLesson } from "@/server/lesson";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Locked } from "../../course";
import { LessonBody } from "./lesson-body";

export const dynamic = "force-dynamic";

export default async function Lesson({
  params,
}: {
  params: Promise<{ courseId: string; lessonId: string }>;
}) {
  const account = await viewer();
  if (!account || account.role !== "learner") notFound();
  const { courseId, lessonId } = await params;
  const result = await probeLesson(account, { schoolId: account.schoolId, courseId, lessonId });
  if (!result.resourceId || result.resourceId !== lessonId) notFound();

  return (
    <div className="mx-auto max-w-4xl">
      <Breadcrumbs
        items={[
          { label: "My courses", href: "/learn" },
          { label: "SQL Basics", href: "/learn" },
          { label: "Lesson 1" },
        ]}
      />
      <article className="surface">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
          <p className="eyebrow">SQL Basics · Cohort C</p>
          <Link className="back-link text-xs" href="/learn">
            ← My courses
          </Link>
        </div>
        {result.reason === "ALLOWED" ? <LessonBody /> : <Locked />}
      </article>
    </div>
  );
}
