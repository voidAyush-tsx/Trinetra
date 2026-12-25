import { expect, it } from "vitest";
import { evaluateLessonAccess } from "../../src/server/permissions";
import { localRequest } from "../../src/server/local";

const now = new Date("2027-01-15T06:30:00Z");
const learner = { schoolId: "A", accountId: "pupil", role: "learner" };
const course = { schoolId: "A", id: "sql", cohort: "C" };
const enrolment = {
  schoolId: "A", courseId: "sql", cohort: "C", learnerId: "pupil", active: true,
  start: new Date(+now - 1000), end: new Date(+now + 1000),
};
const lesson = {
  id: "first", schoolId: "A", courseId: "sql", releaseAt: enrolment.start,
  published: true, blocked: false, preview: false, prerequisiteId: null, enrolment,
};

it("requires a learner and matching school, account, course and cohort", () => {
  for (const mismatch of [{ role: "operator" }, { role: "manager" }, { schoolId: "B" }, { accountId: "peer" }]) {
    expect(evaluateLessonAccess({ ...learner, ...mismatch }, course, lesson, now)).toBe("DENIED");
  }
  for (const mismatch of [{ schoolId: "B" }, { courseId: "other" }, { cohort: "D" }, { active: false }]) {
    expect(evaluateLessonAccess(learner, course, { ...lesson, enrolment: { ...enrolment, ...mismatch } }, now)).toBe("DENIED");
  }
});

it("honours the exact half-open term and fails closed on incomplete evidence", () => {
  expect(evaluateLessonAccess(learner, course, lesson, enrolment.start)).toBe("ALLOWED");
  expect(evaluateLessonAccess(learner, course, lesson, enrolment.end)).toBe("EXPIRED");
  expect(evaluateLessonAccess(learner, course, lesson, new Date(NaN))).toBe("UNKNOWN");
  expect(evaluateLessonAccess(learner, course, { ...lesson, enrolment: null }, now)).toBe("NO_ENROLMENT");
  expect(evaluateLessonAccess(learner, course, { ...lesson, releaseAt: enrolment.end }, now)).toBe("NOT_RELEASED");
  expect(evaluateLessonAccess(learner, course, { ...lesson, prerequisiteId: "prior" }, now)).toBe("PREREQUISITE");
  for (const denied of [{ blocked: true }, { preview: true }, { published: false }]) {
    expect(evaluateLessonAccess(learner, course, { ...lesson, ...denied }, now)).toBe("DENIED");
  }
});

it("rejects public hosts, remote peers and ambiguous forwarding chains", () => {
  const origin = "http://127.0.0.1:3000";
  const local = { host: "127.0.0.1:3000", "x-forwarded-for": "127.0.0.1" };
  expect(localRequest(new Headers(local), origin)).toBe(true);
  const overrides: Record<string, string>[] = [
    { host: "example.org" }, { "x-forwarded-host": "example.org" }, { origin: "null" },
    { "x-forwarded-for": "192.0.2.10" }, { "x-forwarded-for": "127.0.0.1, 127.0.0.1" },
    { "x-forwarded-proto": "https" }, { "x-real-ip": "192.0.2.10" },
  ];
  for (const override of overrides) {
    expect(localRequest(new Headers({ ...local, ...override }), origin)).toBe(false);
  }
});
