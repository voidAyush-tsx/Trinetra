import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { fixtureClock } from "./clock";

// Repeatable, school-specific fixture UUIDs. Display labels are never DB keys.
export function schoolFixture(suffix: "A" | "B") {
  const ref = `school-${suffix}`;
  function id(name: string) {
    const hex = createHash("sha256").update(`trinetra/step02/${ref}/${name}`).digest("hex");
    return [hex.slice(0, 8), hex.slice(8, 12), "8" + hex.slice(13, 16),
      "a" + hex.slice(17, 20), hex.slice(20, 32)].join("-");
  }
  function purchase(number: number, learner: string) {
    return {
      number, learner, learnerId: id(learner), orderId: id(`order-${number}`),
      lineId: id(`line-${number}`), paymentId: id(`pay-${number}`),
    };
  }
  const primary = purchase(88, "learner-17");
  return {
    ref, suffix, schoolId: id("school"), courseId: id("sql"), lessonId: id("lesson"),
    managerId: id("manager"), operatorId: id("operator"), caseId: id("case"),
    webhookId: id("webhook"), jobId: id("job"), triggerId: id("trigger"),
    primary, purchases: suffix === "A" ? [primary, purchase(89, "learner-18")] : [primary],
    reportedAt: fixtureClock.now(), purchasedAt: new Date("2027-01-14T06:30:00Z"),
    termEnd: new Date("2027-06-30T18:30:00Z"),
  };
}

type Fixture = ReturnType<typeof schoolFixture>;

// Called inside one transaction. The school row marks a complete seed.
// Reruns must never rewrite a previous demonstration, including its evidence.
async function seedSchool(client: PoolClient, f: Fixture) {
  const { schoolId, courseId, primary, purchasedAt, reportedAt } = f;
  const inserted = await client.query(
    "INSERT INTO schools(id, ref) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING",
    [schoolId, f.ref],
  );
  if (!inserted.rowCount) return false;

  await client.query(`INSERT INTO accounts(school_id, id, ref, role)
    VALUES ($1,$2,$3,'manager'), ($1,$4,$5,'operator')`,
    [schoolId, f.managerId, `manager-${f.suffix}`, f.operatorId, `operator-${f.suffix}`]);
  await client.query(`INSERT INTO courses(school_id, id, ref, title)
    VALUES ($1,$2,'sql-basics','SQL Basics')`, [schoolId, courseId]);
  await client.query(`INSERT INTO lessons(school_id, id, course_id, ref, title, is_preview, published, release_at)
    VALUES ($1,$2,$3,'lesson-1','Lesson 1',false,true,$4)`, [schoolId, f.lessonId, courseId, purchasedAt]);
  await client.query(`INSERT INTO policies(school_id, version, effective_at, max_grants, requires_confirmed_job_failure)
    VALUES ($1,3,$2,1,true)`, [schoolId, purchasedAt]);

  await seedPurchases(client,f);

  // No trusted match, grant, approval or success evidence is precomputed.
  await client.query(`INSERT INTO cases(school_id, id, ref, learner_id, state, owner_id, reason, created_at, updated_at)
    VALUES ($1,$2,'case-041',$3,'open',$4,'unverified_report',$5,$5)`,
    [schoolId, f.caseId, primary.learnerId, f.operatorId, reportedAt]);
  await client.query(`INSERT INTO case_triggers(school_id, id, case_id, learner_id, source, source_ref, report, received_at)
    VALUES ($1,$2,$3,$4,'fixture','report-041',$5,$6)`, [schoolId, f.triggerId, f.caseId, primary.learnerId,
    "I paid ₹2,499 for SQL Basics yesterday, but Lesson 1 is locked.", reportedAt]);
  await client.query(`INSERT INTO case_events(school_id, case_id, kind, occurred_at)
    VALUES ($1,$2,'reported',$3)`, [schoolId, f.caseId, reportedAt]);
  return true;
}

export async function seedFixtures(client: PoolClient) {
  const created = [];
  for (const suffix of ["A", "B"] as const) {
    const fixture = schoolFixture(suffix);
    if (await seedSchool(client, fixture)) created.push(fixture.ref);
  }
  return created;
}

async function seedPurchases(client:PoolClient,f:Fixture) {
  const {schoolId,courseId,primary,purchasedAt}=f;
  for (const p of f.purchases) {
    await client.query("INSERT INTO accounts(school_id, id, ref, role) VALUES ($1,$2,$3,'learner')",
      [schoolId, p.learnerId, p.learner]);
    await client.query("INSERT INTO orders(school_id, id, ref, learner_id, purchased_at) VALUES ($1,$2,$3,$4,$5)",
      [schoolId, p.orderId, `order-${p.number}`, p.learnerId, purchasedAt]);
    await client.query(`INSERT INTO order_lines(school_id, id, ref, order_id, learner_id, course_id,
        cohort, amount_paise, currency, term_start, term_end)
      VALUES ($1,$2,$3,$4,$5,$6,'C',249900,'INR',$7,$8)`,
      [schoolId, p.lineId, `line-${p.number}`, p.orderId, p.learnerId, courseId, purchasedAt, f.termEnd]);
    await client.query(`INSERT INTO payments(school_id, id, order_id, provider_account, provider_mode,
        provider_payment_ref, provider_order_ref, status, amount_paise, currency, captured, captured_at,
        amount_refunded, refund_pending, disputed)
      VALUES ($1,$2,$3,'fixture-gateway','fixture',$4,$5,'captured',249900,'INR',true,$6,0,false,false)`,
      [schoolId, p.paymentId, p.orderId, `pay-${p.number}`, `order-${p.number}`, purchasedAt]);
  }

  await client.query(`INSERT INTO webhook_events(school_id, id, provider_account, provider_mode, provider_event_ref,
      payment_id, order_id, course_id, job_ref, received_at, ack_http_status)
    VALUES ($1,$2,'fixture-gateway','fixture',$7,$3,$4,$5,$8,$6,200)`,
    [schoolId, f.webhookId, primary.paymentId, primary.orderId, courseId, new Date(+purchasedAt + 1000),`evt-${primary.number}`,`job-${primary.number}`]);
  await client.query(`INSERT INTO job_history(school_id, id, webhook_id, job_ref, order_id,
      order_line_id, course_id, status, failure_code, observed_at)
    VALUES ($1,$2,$3,$8,$4,$5,$6,'failed','enrolment_write_failed',$7)`,
    [schoolId, f.jobId, f.webhookId, primary.orderId, primary.lineId, courseId, new Date(+purchasedAt + 2000),`job-${primary.number}`]);
}

// A new identity and purchase isolate each run without deleting old evidence.
// No case, grant or receipt exists until the normal learner workflow runs.
export async function seedRun(client:PoolClient) {
  const f=schoolFixture("A");
  const number=Number.parseInt(randomUUID().slice(0,8),16)+1000;
  const primary={number,learner:"run-"+number,learnerId:randomUUID(),orderId:randomUUID(),
    lineId:randomUUID(),paymentId:randomUUID()};
  await seedPurchases(client,{...f,primary,purchases:[primary],webhookId:randomUUID(),jobId:randomUUID()});
  return {id:primary.learnerId,label:primary.learner,role:"learner" as const};
}
