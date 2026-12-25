import "server-only";

type Subject = { schoolId: string; accountId: string; role: string };
type Course = { schoolId: string; id: string; cohort: string };
type Enrolment = {
  schoolId: string; learnerId: string; courseId: string; cohort: string;
  active: boolean; start: Date; end: Date;
};
type Lesson = {
  id: string; schoolId: string; courseId: string; published: boolean;
  releaseAt: Date; preview: boolean; prerequisiteId: string | null;
  blocked: boolean; enrolment: Enrolment | null;
};

export type AccessReason = "NO_ENROLMENT" | "EXPIRED" | "NOT_RELEASED" |
  "PREREQUISITE" | "DENIED" | "ALLOWED" | "UNKNOWN";

export function evaluateLessonAccess(
  subject: Subject, course: Course, lesson: Lesson, now: Date,
): AccessReason {
  if (subject.role !== "learner" || !subject.accountId || !subject.schoolId ||
      subject.schoolId !== course.schoolId || course.schoolId !== lesson.schoolId ||
      !course.id || course.id !== lesson.courseId || !course.cohort || !lesson.id) return "DENIED";
  if (!Number.isFinite(+now) || !Number.isFinite(+lesson.releaseAt)) return "UNKNOWN";
  if (lesson.blocked !== false || lesson.preview !== false || lesson.published !== true) return "DENIED";
  if (lesson.releaseAt > now) return "NOT_RELEASED";
  // There is no trusted prerequisite completion source in the one-lesson demo.
  if (lesson.prerequisiteId !== null) return "PREREQUISITE";
  const access = lesson.enrolment;
  if (!access) return "NO_ENROLMENT";
  if (access.schoolId !== subject.schoolId || access.learnerId !== subject.accountId ||
      access.courseId !== course.id || access.cohort !== course.cohort || access.active !== true) return "DENIED";
  if (!(access.start instanceof Date) || !(access.end instanceof Date) || !(access.start < access.end)) return "UNKNOWN";
  if (now < access.start) return "NOT_RELEASED";
  if (now >= access.end) return "EXPIRED";
  return "ALLOWED";
}
