import { spawn } from "node:child_process";
import { once } from "node:events";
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
  test.setTimeout(95000);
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
    const data = {message:"I paid ₹2,499 for SQL Basics yesterday, but Lesson 1 is locked.",courseHint:a.courseId};
    const headers = {Origin:origin,"Idempotency-Key":"first-report"};
    const post = (body:object,key=headers["Idempotency-Key"]) => page.request.post("/api/cases",
      {data:body,headers:{...headers,"Idempotency-Key":key}});
    expect((await page.request.post("/api/cases",{data,headers:{...headers,Origin:"https://example.org"}})).status()).toBe(403);
    expect((await post({...data,thread_id:"untrusted"})).status()).toBe(422);
    expect((await post({message:" "})).status()).toBe(422);
    expect((await post({message:"x".repeat(2001)})).status()).toBe(422);
    expect((await post(data,"")).status()).toBe(422);
    const accepted=await post(data);
    expect(accepted.status()).toBe(202);
    const {caseId,statusUrl}=await accepted.json();
    expect(statusUrl).toBe("/api/cases/"+caseId);
    expect(await (await post(data)).json()).toEqual({caseId,statusUrl});
    expect((await post({...data,message:"changed"})).status()).toBe(409);
    expect((await (await post(data,"second-report")).json()).caseId).toBe(caseId);
    expect((await other.request.get(statusUrl)).status()).toBe(404);
    expect((await other.request.get(statusUrl+"/events")).status()).toBe(404);
    const child = (file:string) => spawn(process.execPath,["--conditions=react-server","--import","tsx",file],
      {stdio:"inherit",env:{...process.env,NODE_OPTIONS:""}});
    if (process.env.TRINETRA_AUTO_TEST!=="1") {
      await query("UPDATE courses SET requires_review=true WHERE school_id=$1 AND id=$2",[a.schoolId,a.courseId]);
      const paused=child("src/worker/main.ts");
      try {
        await expect.poll(async()=> (await query(`SELECT count(*)::int n FROM tasks t JOIN proposals p
          ON p.school_id=t.school_id AND p.case_id=t.case_id WHERE t.school_id=$1 AND t.case_id=$2
          AND t.kind='workflow' AND t.lease_owner IS NULL AND t.run_at=p.expires_at`,[a.schoolId,caseId])).rows[0].n,
          {timeout:18000}).toBe(1);
      } finally {
        paused.kill("SIGTERM");
        await once(paused,"exit");
      }
      expect((await (await page.request.get(statusUrl)).json()).state).toBe("AWAITING_APPROVAL");
      await verify(page,"NO_ENROLMENT");
      const reviewer=await browser.newPage({baseURL:origin});
      try {
        await login(reviewer,"operator-A");
        const detail="/api/ops/cases/"+caseId;
        expect((await reviewer.request.get(detail)).status()).toBe(200);
        expect((await reviewer.request.get("/api/ops/approvals")).status()).toBe(403);
        expect((await page.request.get(detail)).status()).toBe(403);
        const id=(await query(`SELECT a.id FROM approvals a JOIN proposals p ON p.school_id=a.school_id
          AND p.id=a.proposal_id WHERE p.school_id=$1 AND p.case_id=$2`,[a.schoolId,caseId])).rows[0].id;
        const url="/api/ops/approvals/"+id+"/decision";
        const choice={action:"APPROVE",reason:"Original purchase verified",expectedVersion:4};
        for (const user of [reviewer,page]) expect((await user.request.post(url,{headers,data:choice})).status()).toBe(403);
        await login(reviewer,"manager-A");
        expect((await reviewer.request.get("/api/ops/cases/"+b.caseId)).status()).toBe(404);
        expect((await reviewer.request.post(url,{headers:{...headers,Origin:"https://example.org"},data:choice})).status()).toBe(403);
        expect((await reviewer.request.post(url,{headers:{Origin:origin},data:choice})).status()).toBe(422);
        expect((await (await reviewer.request.get("/api/ops/approvals")).json()).approvals[0].id).toBe(id);
        await reviewer.getByRole("link",{name:/Review queue/}).click();
        await reviewer.getByRole("link",{name:"Grant SQL Basics to learner 17 through 30 June 2027"}).click();
        await expect(reviewer.getByText(/Expires in/)).toBeVisible();
        await reviewer.getByLabel("Decision reason").fill(choice.reason);
        const response=reviewer.waitForResponse(r=>r.url().endsWith(url));
        await reviewer.getByRole("button",{name:"Approve once"}).click();
        expect((await response).status()).toBe(200);
        await expect(reviewer.getByText(/Approved once\./)).toBeVisible();
        await expect(reviewer.getByRole("button",{name:"Approve once"})).toHaveCount(0);
        console.log("Manager approval", (await (await reviewer.request.get(detail)).json()).review.status);
      } finally {
        await reviewer.close();
      }
    }
    const crashed=child("tests/e2e/crash-worker.ts");
    expect(await once(crashed,"exit")).toEqual([null,"SIGKILL"]);
    const operations=async()=> (await query("SELECT id FROM operations WHERE school_id=$1 AND case_id=$2",[a.schoolId,caseId])).rows;
    const committed=await operations();
    expect(committed).toHaveLength(1);
    expect((await (await page.request.get(statusUrl)).json()).state).toBe("VERIFYING");
    await verify(page,"ALLOWED");
    const worker=child("src/worker/main.ts");
    try {
      await expect.poll(async()=> (await (await page.request.get(statusUrl)).json()).state,
        {timeout:24000,intervals:[500,1000]}).toBe("CLOSED");
    } finally {
      if (worker.exitCode===null && !worker.signalCode) { worker.kill("SIGTERM"); await once(worker,"exit"); }
    }
    expect(await operations()).toEqual(committed);
    expect((await query("SELECT 1 FROM enrolments WHERE school_id=$1 AND order_line_id=$2",[a.schoolId,a.primary.lineId])).rowCount).toBe(1);
    const messages=(await (await page.request.get("/api/inbox")).json()).messages;
    expect(messages).toHaveLength(1);
    expect(messages[0].link).toBe(lessonPath);
    expect((await (await other.request.get("/api/inbox")).json()).messages).toHaveLength(0);
    const events=(await (await page.request.get(statusUrl+"/events?after=1")).json()).events;
    expect(events[0].sequence).toBe(2);
    expect(events.at(-1).state).toBe("CLOSED");
    expect(JSON.stringify(events)).not.toMatch(/pay-88|provider|thread|learner-17|I paid/);
    console.log("HTTP recovery",events.map((e:{kind:string})=>e.kind).join(" → "),"| one original grant and receipt");
    await page.goto("/learn");
    const inbox = page.locator("section").filter({ hasText: "Support inbox" });
    await expect(inbox).toContainText("Your SQL Basics access is back.");
    await inbox.getByRole("link").click();
    await expect(page.locator("code")).toContainText(marker);
    await page.goto("/learn");
    await inbox.getByRole("button").click();
    await expect(inbox).toContainText("Your access request is still open.");
    expect((await page.request.post(statusUrl+"/replies",{headers,data:{message:"Still locked"}})).status()).toBe(202);
    expect((await (await page.request.get(statusUrl)).json()).state).toBe("REOPENED");
    expect((await page.request.get(statusUrl+"/events?after=-1")).status()).toBe(422);
    const unrelated = await other.request.post("/api/cases",{data,headers});
    expect(unrelated.status()).toBe(202);
    expect((await unrelated.json()).caseId).not.toBe(caseId);
    expect((await other.request.post(statusUrl+"/replies",{headers,data:{message:"Not mine"}})).status()).toBe(404);
    await query("UPDATE api_limits SET requests=20,window_start=date_trunc('minute',clock_timestamp()) WHERE school_id=$1 AND account_id=$2 AND mutation",
      [a.schoolId,a.purchases[1].learnerId]);
    expect((await other.request.post("/api/cases",{data,headers})).status()).toBe(429);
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
    expect((await page.request.get(statusUrl)).status()).toBe(401);
    const signedOut = await page.goto(lessonPath);
    expect(signedOut?.status()).toBe(404);
    expect((await signedOut!.text()).includes(marker)).toBe(false);
    await verify(other, "NO_ENROLMENT");
  } finally {
    await other.close();
  }
});
