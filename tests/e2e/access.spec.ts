import { decideCase } from "../../src/server/cases";
import { fixtureControls, repair } from "../../src/server/repair";
import { processRepairTask } from "../../src/server/outbox";
import { test, expect, type Page } from "@playwright/test";
import { closePool, query } from "../../src/server/db";
import { schoolFixture } from "../../src/server/fixtures";
import { lessonOne, lessonPath, probeLesson } from "../../src/server/lesson";
import { resolveSession, sessionCookie } from "../../src/server/sessions";
import type { AccessReason } from "../../src/server/permissions";

const a = schoolFixture("A");
const b = schoolFixture("B");
const marker = "FROM library_books;";
const origin = "http://127.0.0.1:3100";

test.beforeAll(async () => {
  const db = await query("SELECT current_schema() AS name");
  expect(db.rows[0].name).toMatch(/^browser_[a-f0-9]{32}$/);
});
test.afterAll(closePool);

async function login(page: Page, label: string) {
  await page.goto("/demo");
  await page.getByRole("button", { name: new RegExp(label) }).click({ timeout: 6000 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  const cookie = (await page.context().cookies()).find(c => c.name === sessionCookie);
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Strict");
  expect(cookie?.expires).toBeGreaterThan(Date.now() / 1000);
  return cookie!.value;
}

async function verify(page: Page, reason: AccessReason, target = lessonOne) {
  const cookie = (await page.context().cookies()).find(c => c.name === sessionCookie);
  const subject = await resolveSession(cookie?.value);
  if (!subject) throw Error("Missing session");
  const probe = await probeLesson(subject, target);
  expect(probe.reason).toBe(reason);
  expect(probe.checkedAt.toISOString()).toBe("2027-01-15T06:30:00.000Z");
  const url = `/learn/${target.courseId}/${target.lessonId}`;
  const response = await page.goto(url);
  const allowed = reason === "ALLOWED";
  expect(response?.headers()["cache-control"]).toContain("no-store");
  expect((await response!.text()).includes(marker)).toBe(allowed);
  expect((await response!.text()).includes(cookie!.value)).toBe(false);
  const flight = await page.request.get(url, { headers: { RSC: "1" } });
  expect(flight.headers()["content-type"]).toContain("text/x-component");
  expect((await flight.text()).includes(marker)).toBe(allowed);
  if (probe.resourceId === null) {
    expect(response?.status()).toBe(404);
  } else {
    expect(probe.resourceId).toBe(a.lessonId);
    expect(response?.status()).toBe(200);
    if (allowed) await expect(page.locator("code")).toContainText(marker);
    else await expect(page.getByRole("heading", { name: "Lesson 1 is locked" })).toBeVisible();
  }
}

test("validates origin, challenge and allowlisted form fields before sign-in", async ({ page }) => {
  await page.goto("/demo");
  const csrf = await page.locator('input[name="csrf"]').inputValue({ timeout: 6000 });
  const submit = (form: Record<string, string>, site = origin) =>
    page.request.post("/auth/sign-in", { form, headers: { Origin: site }, maxRedirects: 0 });
  for (const response of [
    await submit({ slot: "one", csrf }, "https://example.org"),
    await submit({ slot: "one" }),
    await submit({ slot: "one", csrf, role: "manager" }),
    await submit({ slot: "learner-17", csrf }),
  ]) expect(response.status()).toBe(403);
  expect((await page.context().cookies()).some(c => c.name === sessionCookie)).toBe(false);
});

test("sessions rotate, staff read only their permitted records and cannot open content", async ({ page }) => {
  for (const school of [a, b]) {
    await query(`INSERT INTO proposals(school_id,case_id,policy_version,action,created_at)
      VALUES ($1,$2,3,$3,$4)`, [school.schoolId, school.caseId, "review-" + school.ref, school.reportedAt]);
  }
  const old = await login(page, "operator-A");
  await expect(page.getByText(/review-school/)).toHaveCount(0);
  await expect(page.getByText("case-041")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Proposals" })).toHaveCount(0);
  await verify(page, "DENIED");
  const current = await login(page, "manager-A");
  expect(old === current).toBe(false);
  expect(await resolveSession(old)).toBeNull();
  await expect(page.getByRole("heading", { name: "Proposals" })).toBeVisible();
  await expect(page.getByText(/review-school-A/)).toBeVisible();
  await expect(page.getByText(/review-school-B/)).toHaveCount(0);
  await verify(page, "DENIED");
});

test("bound probe and real lesson agree across identities, visibility changes and sign-out", async ({ page, browser }) => {
  test.setTimeout(60000);
  const anonymous = await page.goto(lessonPath);
  expect(anonymous?.status()).toBe(404);
  expect((await anonymous!.text()).includes(marker)).toBe(false);
  const original = await login(page, "learner-17");
  await expect(page.getByText("Lesson 1 is locked")).toBeVisible();
  const bound = await resolveSession(original);
  if (!bound) throw Error("Expected learner session");
  const stored = await query("SELECT token_hash FROM sessions WHERE school_id=$1 AND id=$2", [a.schoolId, bound.sessionId]);
  expect(/^[a-f0-9]{64}$/.test(stored.rows[0].token_hash)).toBe(true);
  expect(stored.rows[0].token_hash === original).toBe(false);
  const badLogout = await page.request.post("/auth/sign-out", {
    headers: { Origin: origin }, form: { csrf: "invalid" }, maxRedirects: 0,
  });
  expect(badLogout.status()).toBe(403);
  expect((await page.goto("/ops"))?.status()).toBe(404);
  await verify(page, "NO_ENROLMENT");
  await page.getByRole("link", { name: "Report missing access" }).click();
  await expect(page).toHaveURL(`/support?course=${a.courseId}`);
  await verify(page, "DENIED", { schoolId: b.schoolId, courseId: b.courseId, lessonId: b.lessonId });
  await verify(page, "DENIED", { ...lessonOne, lessonId: b.lessonId });
  const other = await browser.newPage({ baseURL: origin });
  try {
    await login(other, "learner-18");
    await verify(other, "NO_ENROLMENT");
    // All mutations below target the disposable browser schema only.
    const ready = await decideCase({ schoolId:a.schoolId, caseId:a.caseId, expectedVersion:1 },bound,{},fixtureControls);
    expect(ready.state).toBe("READY");
    expect((await repair({ caseId:a.caseId,expectedVersion:ready.version })).kind).toBe("committed");
    await verify(page, "ALLOWED");
    await processRepairTask();
    await processRepairTask();
    await page.goto("/learn");
    const inbox = page.locator("section").filter({ hasText: "Support inbox" });
    await expect(inbox).toContainText("Your SQL Basics access is back.");
    await inbox.getByRole("link").click();
    await expect(page.locator("code")).toContainText(marker);
    await page.goto("/learn");
    await inbox.getByRole("button").click();
    await expect(inbox).toContainText("Your access request is still open.");
    await query("UPDATE lessons SET published=false WHERE school_id=$1 AND id=$2", [a.schoolId, a.lessonId]);
    await verify(page, "DENIED");
    await query("UPDATE lessons SET published=true WHERE school_id=$1 AND id=$2", [a.schoolId, a.lessonId]);
    await verify(page, "ALLOWED");
    await verify(other, "NO_ENROLMENT");
    await query("INSERT INTO permission_overrides VALUES ($1,$2,$3,'fixture')", [a.schoolId, a.primary.learnerId, a.lessonId]);
    await verify(page, "DENIED");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/");
    expect(await resolveSession(original)).toBeNull();
    expect((await probeLesson(bound, lessonOne)).resourceId).toBeNull();
    expect((await page.context().cookies()).some(c => c.name === sessionCookie)).toBe(false);
    const signedOut = await page.goto(lessonPath);
    expect(signedOut?.status()).toBe(404);
    expect((await signedOut!.text()).includes(marker)).toBe(false);
    await verify(other, "NO_ENROLMENT");
  } finally {
    await other.close();
  }
});
