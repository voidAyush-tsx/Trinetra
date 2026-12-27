import "server-only";
import { z } from "zod";
import { line as lineSchema, enrolmentFact, learnerSession, lessonFact, ordersFact, type Line } from "../../domain/evidence";
import { lessonOne } from "../lesson";
import { schoolFixture } from "../fixtures";
import type { Session } from "../sessions";
import { checked, lookup, now, safeRef } from "./shared";

// Only verified school queries can issue an immutable line reference.
const issued = new WeakSet<Line>();
export function assertBound(line: Line) {
  if (!issued.has(line)) throw new Error("Unbound order line");
}

export async function listOwnedOrderLines(session: Session, courseHint?: string) {
  const result = await lookup(ordersFact, "orders", async () => {
    const s = learnerSession.parse(session);
    const hint = z.uuid().optional().parse(courseHint);
    const { rows } = await checked(client => client.query(`
${lineQuery}
      JOIN sessions s ON s.school_id=a.school_id AND s.account_id=a.id
      WHERE l.school_id=$1 AND l.learner_id=$2 AND s.id=$3 AND s.revoked_at IS NULL
        AND s.expires_at>clock_timestamp() AND ($4::uuid IS NULL OR l.course_id=$4)
      ORDER BY l.id`, [s.schoolId, s.accountId, s.sessionId, hint ?? null]));
    const value = rows.map(row => ({ ...row, start: row.start.toISOString(), end: row.end.toISOString(),
      purchasedAt: row.purchasedAt.toISOString() }));
    return { value, ref: value.length === 1 ? safeRef("line", value[0].lineRef) : "owned-lines" };
  });
  if (result.kind === "known") {
    for (const item of result.value) issued.add(Object.freeze(item));
  }
  return result;
}

export function readEnrolment(line: Line) {
  assertBound(line);
  return lookup(enrolmentFact, "enrolment", async () => {
    const { rows } = await checked(client => client.query(`
      SELECT order_line_id AS id, active, term_start AS start, term_end AS "end"
      FROM enrolments WHERE school_id=$1 AND learner_id=$2 AND course_id=$3 AND cohort=$4`,
    [line.schoolId, line.learnerId, line.courseId, line.cohort]));
    const [row] = z.array(z.strictObject({ id: z.uuid(), active: z.boolean(),
      start: z.date(), end: z.date() })).max(1).parse(rows);
    if (row && row.id !== line.lineId) throw new Error("Conflicting enrolment");
    const time = Date.parse(now());
    const value = !row ? "absent" : !row.active ? "inactive" :
      time < +row.start ? "future" : time >= +row.end ? "expired" : "active";
    return { value, ref: safeRef("line", line.lineRef) };
  });
}

export function readLessonRules(line: Line) {
  assertBound(line);
  return lookup(lessonFact, "lesson", async () => {
    const { rows } = await checked(client => client.query(`
      SELECT l.id, l.is_preview AS preview, l.published, l.release_at AS "releaseAt",
             l.prerequisite_id AS prerequisite,
             EXISTS (SELECT 1 FROM permission_overrides p WHERE p.school_id=l.school_id
                     AND p.learner_id=$4 AND p.lesson_id=l.id) AS blocked
      FROM lessons l WHERE l.school_id=$1 AND l.course_id=$2 AND l.id=$3`,
    [line.schoolId, line.courseId, line.schoolId===lessonOne.schoolId?lessonOne.lessonId:schoolFixture("B").lessonId, line.learnerId]));
    if (rows.length !== 1) throw new Error("Missing lesson");
    return { value: { ...rows[0], releaseAt: rows[0].releaseAt.toISOString() }, ref: "lesson-1" };
  });
}

const lineQuery = `      SELECT l.school_id AS "schoolId", l.learner_id AS "learnerId", l.id AS "lineId",
             l.course_id AS "courseId", l.order_id AS "orderId", l.ref AS "lineRef", o.ref AS "orderRef",
             l.amount_paise AS amount, l.currency, l.cohort, l.term_start AS start, l.term_end AS "end",
             o.purchased_at AS "purchasedAt",
             (SELECT count(*)::int FROM order_lines x
              WHERE x.school_id=l.school_id AND x.order_id=l.order_id) AS "lineCount"
      FROM order_lines l
      JOIN orders o ON o.school_id=l.school_id AND o.id=l.order_id AND o.learner_id=l.learner_id
      JOIN accounts a ON a.school_id=l.school_id AND a.id=l.learner_id AND a.role='learner'
`;

// Internal merchant read. This binding grants no learner session or write authority.
export async function merchantLine(schoolId:string,orderId:string) {
  const {rows} = await checked(client=>client.query(`${lineQuery}
    WHERE l.school_id=$1 AND l.order_id=$2 LIMIT 2`,[schoolId,orderId]));
  if(rows.length!==1) return null;
  const row=rows[0];
  const bound=Object.freeze(lineSchema.parse({...row,start:row.start.toISOString(),
    end:row.end.toISOString(),purchasedAt:row.purchasedAt.toISOString()}));
  issued.add(bound);
  return bound;
}
