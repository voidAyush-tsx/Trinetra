import {chromium,expect,type Page} from "@playwright/test";
import {mkdir,writeFile} from "node:fs/promises";
import {query} from "../src/server/db";
import {lessonOne,lessonPath} from "../src/server/lesson";

const school=lessonOne.schoolId;
const ticket="I paid ₹2,499 yesterday, but Lesson 1 is still locked.";
async function proof(id:string) {
  const {rows:[row]}=await query(`SELECT right(c.ref,6) AS ref,c.state,c.handoff_team AS queue,
    (SELECT count(*)::int FROM operations o WHERE o.school_id=c.school_id AND o.case_id=c.id) AS operations,
    (SELECT count(*)::int FROM enrolments n WHERE n.school_id=c.school_id AND n.order_line_id=l.id) AS grants,
    (SELECT count(*)::int FROM inbox_messages m WHERE m.school_id=c.school_id AND m.case_id=c.id
      AND m.purpose='repair' AND m.delivered_at IS NOT NULL) AS notices,
    right(o.id::text,8) AS grant,right(m.receipt_ref,8) AS receipt,
    EXISTS (SELECT 1 FROM case_events e WHERE e.school_id=c.school_id AND e.case_id=c.id
      AND e.kind='response_recovered' AND e.details->>'operationId'=o.id::text) AS recovered,
    (SELECT count(DISTINCT e.source)::int FROM evidence e WHERE e.school_id=c.school_id AND e.case_id=c.id
      AND e.source IN ('lesson_probe','delivery_probe') AND e.value->>'resourceId'=$3 AND e.value->>'reason'='ALLOWED'
      AND e.value->>'operationId'=o.id::text AND e.value->>'learnerId'=c.learner_id::text) AS proofs
    FROM cases c JOIN order_lines l ON l.school_id=c.school_id AND l.id=c.trusted_order_line_id AND l.learner_id=c.learner_id
    LEFT JOIN enrolments n ON n.school_id=c.school_id AND n.order_line_id=l.id AND n.learner_id=c.learner_id
      AND n.active AND n.term_start=l.term_start AND n.term_end=l.term_end
    LEFT JOIN operations o ON o.school_id=c.school_id AND o.case_id=c.id AND o.enrolment_id=n.id AND o.status='succeeded'
    LEFT JOIN inbox_messages m ON m.school_id=c.school_id AND m.case_id=c.id AND m.learner_id=c.learner_id
      AND m.purpose='repair' AND m.delivered_at IS NOT NULL
    WHERE c.school_id=$1 AND c.id=$2`,[school,id,lessonOne.lessonId]);
  return row;
}

async function report(page:Page) {
  await page.getByRole("link",{name:"Report missing access"}).click();
  await page.getByLabel("What happened?").fill(ticket);
  const response=page.waitForResponse(r=>r.url().endsWith("/api/cases") && r.request().method()==="POST");
  await page.getByRole("button",{name:"Send request"}).click();
  const res=await response;
  expect(res.status()).toBe(202);
  const {caseId}=await res.json();
  await page.waitForURL("**/support/"+caseId);
  return caseId as string;
}

export async function smoke(run:{schema:string;origin:string;main:string;blocked:string;incident:string}) {
  const dir=".trinetra-demo/"+run.schema;
  await mkdir(dir,{mode:0o700});
  const browser=await chromium.launch();
  const timings:Record<string,number>={};
  let previous=performance.now();
  function mark(step:string) {
    const now=performance.now();
    timings[step]=Math.round(now-previous);
    previous=now;
    console.log(step,timings[step],"ms");
  }
  async function login(path:string,name:RegExp,dest:string) {
    const context=await browser.newContext({baseURL:run.origin,viewport:{width:1440,height:960}});
    await context.route("**/*",route=>new URL(route.request().url()).origin===run.origin?route.continue():route.abort());
    const page=await context.newPage();
    await page.goto(path);
    await page.getByRole("button",{name}).click();
    await page.waitForURL("**/"+dest);
    return page;
  }
  async function shot(page:Page,name:string) {
    await page.screenshot({path:dir+"/"+name+".png",animations:"disabled"});
  }
  try {
    const learner=await login("/demo?run="+run.main,/Open learner run-/,"learn");
    const staff=await login("/demo",/operator-A/,"ops");
    const manager=await login("/demo",/manager-A/,"ops");
    for(const page of [learner,staff]) {
      await page.goto("/demo");
      await expect(page.getByRole("button",{name:"Start scenario"})).toHaveCount(0);
      const headers={Origin:run.origin};
      expect((await page.request.post("/api/demo/runs",{headers,data:{scenario:"PENDING"}})).status()).toBe(403);
      expect((await page.request.post("/api/demo/runs/"+run.main+"/faults",{headers,data:{fault:"REFUND"}})).status()).toBe(403);
    }
    await manager.goto("/demo");
    await manager.locator("select[name=scenario]").selectOption("REFUND_WHILE_WAITING");
    await manager.getByRole("button",{name:"Start scenario"}).click();
    const path=await manager.getByRole("link",{name:/Learner link/}).getAttribute("href");
    const other=await login(path!,/Open learner run-/,"learn");
    await learner.goto("/learn");
    expect(await (await learner.request.get(lessonPath)).text()).not.toContain("FROM library_books;");
    mark("setup");
    await expect(learner.getByText("Lesson 1 is locked")).toBeVisible();
    await shot(learner,"01-locked");
    const id=await report(learner);
    await expect.poll(async()=> (await (await learner.request.get("/api/cases/"+id)).json()).state,
      {timeout:30000}).toBe("CLOSED");
    await staff.goto("/ops/cases/"+id);
    await expect(staff.getByText(/Matched capture · Webhook HTTP 200/)).toBeVisible();
    await shot(staff,"02-evidence");
    mark("reportAndMatch");
    const recovery=staff.getByText(/Simulated timeout after commit/);
    await recovery.scrollIntoViewIfNeeded();
    await shot(staff,"03-recovery");
    await staff.getByRole("link",{name:"View independent lesson check"}).click();
    await expect(staff.locator("#proof")).toContainText("Allowed");
    await shot(staff,"04-proof");
    const main=await proof(id);
    expect(main).toMatchObject({state:"closed",operations:1,grants:1,notices:1,proofs:2,recovered:true,
      grant:expect.any(String),receipt:expect.any(String)});
    await learner.goto("/inbox");
    await expect(learner.getByRole("article")).toHaveCount(1);
    await shot(learner,"05-inbox");
    await learner.getByRole("link",{name:/Open Lesson 1/}).click();
    await expect(learner.locator("main")).toContainText("FROM library_books;");
    await shot(learner,"06-lesson");
    mark("recoveryAndLesson");

    const review=await report(other);
    await expect(other.getByRole("heading",{name:"Waiting for a school manager"})).toBeVisible({timeout:30000});
    const decision=await manager.context().newPage();
    await decision.goto("/ops/cases/"+review);
    await expect(decision.getByText(/Policy v3 · restricted course/i)).toBeVisible();
    await decision.getByLabel("Decision reason").fill("Checked the original term and payment.");
    expect(await proof(review)).toMatchObject({state:"awaiting_approval",operations:0,grants:0,notices:0});
    await shot(decision,"07-review");
    const fault=manager.waitForResponse(r=>r.url().endsWith("/faults"));
    await manager.getByRole("button",{name:"Simulate refund during review"}).click();
    expect((await fault).status()).toBe(200);
    const refusal=decision.waitForResponse(r=>r.url().endsWith("/decision"));
    await decision.getByRole("button",{name:"Approve once"}).click();
    expect((await refusal).status()).toBe(409);
    await expect(decision.getByRole("heading",{name:"Billing queue"})).toBeVisible({timeout:15000});
    await expect(decision.getByText(/Grant proposal · stale/i)).toBeVisible();
    const stale=await proof(review);
    expect(stale).toMatchObject({state:"handoff",queue:"billing",operations:0,grants:0,notices:0});
    await shot(decision,"08-refusal");
    await staff.goto("/ops/cases/"+run.blocked);
    await expect(staff.getByText(/Inspect Lesson 1 permissions/).first()).toBeVisible();
    const denied=await proof(run.blocked);
    expect(denied).toMatchObject({state:"handoff",queue:"course admin",operations:1,grants:1,notices:0,grant:expect.any(String)});
    await shot(staff,"09-prestaged-denial");
    mark("reviewAndHandoff");
    await staff.goto("/ops/incidents/"+run.incident);
    await expect(staff.getByText(/Grants paused/)).toBeVisible();
    const links=staff.locator('a[href^="/ops/cases/"]');
    await expect(links).toHaveCount(3);
    const incident=[];
    for(const link of await links.all()) {
      const review=await proof((await link.getAttribute("href"))!.split("/").pop()!);
      expect(review).toMatchObject({operations:0,grants:0,notices:0});
      incident.push(review.ref);
    }
    expect(new Set(incident).size).toBe(3);
    await shot(staff,"10-prestaged-incident");
    mark("incident");
    const reportData={timings,main,stale,denied,incident};
    await writeFile(dir+"/pass.json",JSON.stringify(reportData,null,2));
    console.log("PASS",dir,JSON.stringify(reportData));
  } catch(error) {
    console.error("Rehearsal stopped after",Object.keys(timings).at(-1)??"launch",String(error).slice(0,650));
    throw error;
  } finally {await browser.close();}
}
