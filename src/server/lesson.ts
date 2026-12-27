import "server-only";
import { getClock } from "./clock";
import { checked } from "./adapters/shared";
import { schoolFixture } from "./fixtures";
import { evaluateLessonAccess, type AccessReason } from "./permissions";
import type { Session } from "./sessions";

type Target = { schoolId: string; courseId: string; lessonId: string };
type Checked = { resourceId: string | null; reason: AccessReason; checkedAt: Date };
type Row = {
  school_id: string; course_id: string; lesson_id: string; published: boolean; is_preview: boolean;
  release_at: Date; prerequisite_id: string | null; blocked: boolean;
  learner_id: string | null; cohort: string; active: boolean; term_start: Date; term_end: Date;
};

const a = schoolFixture("A");
export const lessonOne: Target = { schoolId: a.schoolId, courseId: a.courseId, lessonId: a.lessonId };
export const lessonPath = `/learn/${a.courseId}/${a.lessonId}`;

// Internal only. Each call uses a fresh committed snapshot outside any writer's
// transaction. A resource must be the exact lesson for which we have content.
export async function probeLesson(subject: Session, target: Target): Promise<Checked> {
  const clock = getClock();
  if (subject.role !== "learner" || subject.schoolId !== target.schoolId ||
      target.schoolId !== lessonOne.schoolId || target.courseId !== lessonOne.courseId ||
      target.lessonId !== lessonOne.lessonId) {
    return { resourceId: null, reason: "DENIED", checkedAt: clock.now() };
  }
  const { rows } = await checked(client => client.query<Row>(`
    SELECT l.school_id, l.course_id, l.id AS lesson_id, l.published, l.is_preview,
           l.release_at, l.prerequisite_id, e.learner_id, e.cohort, e.active, e.term_start, e.term_end,
           EXISTS (SELECT 1 FROM permission_overrides p
                   WHERE p.school_id=l.school_id AND p.learner_id=a.id AND p.lesson_id=l.id) AS blocked
    FROM lessons l
    JOIN accounts a ON a.school_id=l.school_id AND a.id=$2 AND a.role='learner'
    JOIN sessions s ON s.school_id=a.school_id AND s.account_id=a.id AND s.id=$5
      AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
    LEFT JOIN enrolments e ON e.school_id=l.school_id AND e.course_id=l.course_id AND e.learner_id=a.id
    WHERE l.school_id=$1 AND l.course_id=$3 AND l.id=$4`,
  [subject.schoolId, subject.accountId, target.courseId, target.lessonId, subject.sessionId]));
  const checkedAt = clock.now();
  // Multiple original terms are ambiguous in this one-time purchase fixture.
  if (rows.length !== 1) return { resourceId: null, reason: "UNKNOWN", checkedAt };
  const row = rows[0];
  const reason = evaluateLessonAccess(subject, {
    schoolId: row.school_id, id: row.course_id, cohort: "C",
  }, {
    schoolId: row.school_id, id: row.lesson_id, courseId: row.course_id,
    published: row.published, preview: row.is_preview, releaseAt: row.release_at,
    prerequisiteId: row.prerequisite_id, blocked: row.blocked,
    // The composite FK pins the learner, course, cohort and term to the original line.
    enrolment: row.learner_id ? {
      schoolId: row.school_id, learnerId: row.learner_id, courseId: row.course_id,
      active: row.active, cohort: row.cohort, start: row.term_start, end: row.term_end,
    } : null,
  }, checkedAt);
  return { resourceId: row.lesson_id, reason, checkedAt };
}
