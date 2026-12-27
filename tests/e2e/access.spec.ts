import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

test("isolated learner and operator follow one repair through a lost response", async ({page,browser})=>{
  test.setTimeout(110000);
  const staff=await browser.newPage({baseURL:origin,viewport:{width:1440,height:960}});
  const directory=await mkdtemp(join(tmpdir(),"trinetra-private-"));
  console.log("Private screenshots",directory);
  async function capture(view:Page,name:string) {
    expect(await view.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await view.screenshot({path:join(directory,name+".png"),fullPage:true,caret:"initial"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  const token=await login(page,"Start new learner run");
  const staffToken=await login(staff,"operator-A");
  expect(token===staffToken).toBe(false);
  await expect(page.getByText("Lesson 1 is locked")).toBeVisible();
  await expect(page.getByText("₹2,499")).toBeVisible();
  await capture(page,"locked-390");
  await page.getByRole("link",{name:"Report missing access"}).press("Enter");
  await expect(page.getByRole("combobox",{name:"Course"})).toHaveValue(a.courseId);
  const keys:string[]=[];
  const polls:number[]=[];
  await page.route(/\/api\/cases\/[^/]+\/events\?after=\d+$/,async route=>{
    polls.push(Number(new URL(route.request().url()).searchParams.get("after")));
    if (polls.length===1) return route.fulfill({status:503});
    return route.continue();
  });
  await page.route("**/api/cases",async route=>{
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length===1) {
      const committed=await route.fetch();
      expect(committed.status()).toBe(202);
      return route.abort("failed");
    }
    return route.continue();
  });
  const text="I paid ₹2,499 for SQL Basics yesterday, but Lesson 1 is locked.";
  const box=page.getByLabel("What happened?");
  await box.fill(text);
  await capture(page,"support-390");
  const send=page.getByRole("button",{name:"Send request"});
  await send.click();
  await expect(page.getByText(/Delivery unconfirmed/)).toBeVisible({timeout:10000});
  await expect(box).toHaveValue(text);
  await send.press("Enter");
  await expect(page).toHaveURL(/support\/[a-f0-9-]+$/,{timeout:10000});
  expect(keys).toEqual([expect.any(String),keys[0]]);
  const url=page.url();
  const id=url.split("/").pop()!;
  await expect(page.getByRole("heading",{name:"Your request has been received."})).toBeVisible();
  expect((await page.request.get("/api/ops/cases/"+id)).status()).toBe(403);
  expect((await staff.request.get("/api/inbox")).status()).toBe(403);
  expect((await query("SELECT 1 FROM case_triggers WHERE school_id=$1 AND case_id=$2",[a.schoolId,id])).rowCount).toBe(1);
  await expect(page.getByText(/Updates paused/)).toBeVisible({timeout:8000});
  await expect(page.getByText(/Updates paused/)).toHaveCount(0,{timeout:10000});
  expect(polls.slice(0,2)).toEqual([1,1]);
  const detail=staff.locator('a[href="/ops/cases/'+id+'"]');
  await expect(detail).toBeVisible({timeout:14000});
  await capture(staff,"queue-1440");
  await detail.click();
  await expect(staff.getByText("Not delivered")).toBeVisible({timeout:10000});
  const worker=spawn(process.execPath,["--conditions=react-server","--import","tsx","src/worker/main.ts"],
    {stdio:"inherit",env:{...process.env,NODE_OPTIONS:""}});
  try {
    await expect(page.getByRole("heading",{name:"Your SQL Basics access is back"})).toBeVisible({timeout:26000});
    await expect(staff.getByText("Confirmed delivery and closed case")).toBeVisible({timeout:12000});
    await expect(staff.getByText("Original term active")).toBeVisible();
    await expect(staff.getByText("Grant recorded for independent checks")).toHaveCount(1);
    await capture(staff,"receipt-1440");
    await staff.setViewportSize({width:390,height:844});
    await capture(staff,"receipt-390");
    const terminalPolls=polls.length;
    await staff.goto("/ops?filter=closed");
    await expect(detail).toBeVisible();
    await capture(staff,"queue-390");
    expect(polls.length).toBe(terminalPolls);
    await page.reload();
    await expect(page.getByRole("heading",{name:"Your SQL Basics access is back"})).toBeVisible();
    await capture(page,"restored-390");
    await page.getByRole("link",{name:"Open Lesson 1"}).click();
    await expect(page.locator("code")).toContainText(marker);
    await capture(page,"lesson-390");
    await page.goto("/inbox");
    await expect(page.getByText(/Your SQL Basics access is back/)).toBeVisible();
    await page.getByRole("link",{name:"Reply to support"}).click();
    await page.getByLabel("Reply to support").fill("I still see a lock.");
    await page.getByRole("button",{name:"Send reply"}).click();
    await expect(page.getByText("Reply received.")).toBeVisible();
    await expect(page.getByRole("link",{name:"Open Lesson 1"})).toHaveCount(0);
    await expect.poll(async()=> (await (await page.request.get("/api/cases/"+id)).json()).state,
      {timeout:17000}).toBe("EXPLAINED");
    const reopened=await query(`SELECT
      (SELECT count(*)::int FROM operations WHERE school_id=$1 AND case_id=$2) AS grants,
      (SELECT count(*)::int FROM inbox_messages WHERE school_id=$1 AND case_id=$2 AND receipt_ref IS NOT NULL) AS receipts,
      array_agg(kind ORDER BY sequence) FILTER (WHERE kind IN ('closed','reopened','reply')) AS history
      FROM case_events WHERE school_id=$1 AND case_id=$2`,[a.schoolId,id]);
    expect(reopened.rows[0]).toEqual({grants:1,receipts:1,history:["closed","reopened","reply"]});
    await capture(page,"reopened-390");
    await page.goto("/inbox");
    await expect(page.getByText(/Your SQL Basics access is back/)).toHaveCount(0);
    await login(page,"Start new learner run");
    await expect(page.getByText("Lesson 1 is locked")).toBeVisible();
    expect((await page.request.get("/api/cases/"+id)).status()).toBe(404);
    await page.setViewportSize({width:1440,height:960});
    await capture(page,"locked-1440");
  } finally {
    if (worker.exitCode===null && !worker.signalCode) {worker.kill("SIGTERM");await once(worker,"exit");}
    await staff.close();
  }
});

test("declined and stale proposals remain read-only history",async ({page,browser})=>{
  test.setTimeout(75000);
  const manager=await browser.newPage({baseURL:origin,viewport:{width:390,height:844}});
  await login(manager,"manager-A");
  const worker=spawn(process.execPath,["--conditions=react-server","--import","tsx","src/worker/main.ts"],
    {stdio:"inherit",env:{...process.env,NODE_OPTIONS:""}});
  try {
    for (const stale of [false,true]) {
      await login(page,"Start new learner run");
      // Unclear intent requires real review under the existing agent policy.
      const response=await page.request.post("/api/cases",{headers:{Origin:origin,"Idempotency-Key":"review"},
        data:{message:"Please check my course.",courseHint:a.courseId}});
      expect(response.status()).toBe(202);
      const {caseId}=await response.json();
      await page.goto("/support/"+caseId);
      await expect(page.getByRole("heading",{name:"Waiting for a school manager"})).toBeVisible({timeout:18000});
      await manager.goto("/ops?filter=awaiting_approval");
      await manager.locator('a[href="/ops/cases/'+caseId+'"]').click();
      await expect(manager.getByLabel("Decision reason")).toBeVisible();
      if (stale) {
        // Simulate a changed record in this disposable run only.
        const changed=await query(`UPDATE payments p SET amount_refunded=1 FROM order_lines l JOIN cases c
          ON c.school_id=l.school_id AND c.trusted_order_line_id=l.id
          WHERE c.school_id=$1 AND c.id=$2 AND p.school_id=l.school_id AND p.order_id=l.order_id`,[a.schoolId,caseId]);
        expect(changed.rowCount).toBe(1);
      }
      await manager.getByLabel("Decision reason").fill("Review the current school records.");
      const result=manager.waitForResponse(r=>r.url().endsWith("/decision"));
      await manager.getByRole("button",{name:stale?"Approve once":"Decline"}).click();
      expect((await result).status()).toBe(stale?409:200);
      await expect(manager.getByRole("heading",{name:stale?"Billing queue":"Support queue"})).toBeVisible();
      await expect(page.getByRole("heading",{name:/checking why/})).toBeVisible({timeout:12000});
      await expect(page.locator("main")).not.toContainText(/refund|billing|declined/i);
      await manager.goto("/ops/approvals");
      const archived=manager.getByRole("article").filter({hasText:stale?/stale/i:/declined/i});
      await expect(archived).toHaveCount(1);
      await expect(archived.getByRole("button")).toHaveCount(0);
      await manager.goto("/ops?filter=handoff");
      await expect(manager.locator('a[href="/ops/cases/'+caseId+'"]')).toBeVisible();
      expect((await query("SELECT 1 FROM operations WHERE school_id=$1 AND case_id=$2",[a.schoolId,caseId])).rowCount).toBe(0);
      await expect.poll(async()=> (await query("SELECT 1 FROM tasks WHERE school_id=$1 AND case_id=$2 AND completed_at IS NULL",
        [a.schoolId,caseId])).rowCount,{timeout:12000}).toBe(0);
    }
  } finally {
    if (worker.exitCode===null && !worker.signalCode) {worker.kill("SIGTERM");await once(worker,"exit");}
    await manager.close();
  }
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

test("only a local manager can create a fault run and review a three-order pause",async({page,browser})=>{
  test.setTimeout(60000);
  const post=(url:string,data:object)=>page.request.post(url,{headers:{Origin:origin},data});
  const path="/api/demo/runs";
  const body={scenario:"THREE_FAILURES"};
  await login(page,"learner-17");
  expect((await post(path,body)).status()).toBe(403);
  await login(page,"operator-A");
  expect((await post(path,body)).status()).toBe(403);
  await login(page,"manager-A");
  expect((await post(path,{...body,destination:"external"})).status()).toBe(422);
  const res=await post(path,body);
  expect(res.status()).toBe(201);
  const run=await res.json();
  const other=await browser.newPage({baseURL:origin});
  const worker=spawn(process.execPath,["--conditions=react-server","--import","tsx","src/worker/main.ts"],
    {stdio:"inherit",env:{...process.env,NODE_OPTIONS:"",ENABLE_DEMO_CONTROLS:"true"}});
  try {
    await other.goto(run.learnerPath);
    await other.getByRole("button",{name:/Open learner run-/}).click();
    await expect(other).toHaveURL(/\/learn$/);
    expect((await other.request.post(path+"/"+run.id+"/faults",{headers:{Origin:origin},data:{fault:"REFUND"}})).status()).toBe(403);
    await expect.poll(async()=>(await query("SELECT * FROM incidents WHERE school_id=$1 AND closed_at IS NULL",[a.schoolId])).rowCount,
      {timeout:18000}).toBe(1);
    await page.goto("/ops");
    await page.getByRole("link",{name:/Review 3 affected/}).click();
    await expect(page.getByText(/3 orders · Owner operator-A/)).toBeVisible();
    await expect(page.getByRole("link",{name:/Case ••/})).toHaveCount(3);
    expect((await other.request.get(page.url())).status()).toBe(404);
    await page.getByRole("checkbox").check();
    await page.getByLabel("Reason to resume").fill("Reviewed the three isolated job failures");
    await page.getByRole("button",{name:"Lift pause"}).click();
    await expect(page.getByRole("heading",{name:/Pause lifted/})).toBeVisible();
  } finally {
    await other.close();
    if(worker.exitCode===null && !worker.signalCode) {worker.kill("SIGTERM");await once(worker,"exit");}
  }
});
