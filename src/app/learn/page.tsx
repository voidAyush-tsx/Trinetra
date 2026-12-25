import { notFound } from "next/navigation";
import { viewer } from "@/server/auth-request";
import { lessonOne, probeLesson } from "@/server/lesson";
import Unavailable from "../unavailable";
import { Course } from "./course";

export default async function Learn() {
  const account = await viewer();
  if (!account) return <Unavailable title="Learn">Courses are unavailable until you sign in as a learner.</Unavailable>;
  if (account.role !== "learner") notFound();
  const result = await probeLesson(account, lessonOne);
  if (!result.resourceId) notFound();
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">My courses</h1>
      <Course allowed={result.reason === "ALLOWED"} />
    </>
  );
}
