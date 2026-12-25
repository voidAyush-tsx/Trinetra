import Link from "next/link";
import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { probeLesson } from "@/server/lesson";
import { Locked } from "../../course";
import { LessonBody } from "./lesson-body";

export const dynamic = "force-dynamic";

export default async function Lesson({ params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const account = await viewer();
  if (!account || account.role !== "learner") notFound();
  const { courseId, lessonId } = await params;
  const result = await probeLesson(account, { schoolId: account.schoolId, courseId, lessonId });
  if (!result.resourceId || result.resourceId !== lessonId) notFound();
  return (
    <article className="surface">
      <Link className="back-link" href="/learn">← My courses</Link>
      <p className="eyebrow mt-9">SQL Basics · Cohort C</p>
      <div className="mt-5">
        {result.reason === "ALLOWED" ? <LessonBody /> : <Locked />}
      </div>
    </article>
  );
}
