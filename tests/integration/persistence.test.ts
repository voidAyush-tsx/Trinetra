import { loadEnvConfig } from "@next/env";
import { randomUUID } from "node:crypto";
import { escapeIdentifier, type PoolClient } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fixtureClock, getClock } from "../../src/server/clock";
import { getConfig } from "../../src/server/config";
import { closePool, query, transaction } from "../../src/server/db";
import { schoolFixture, seedFixtures } from "../../src/server/fixtures";
import { migrate } from "../../src/server/migrations";
import {
  caseEvents, currentPolicy, jobHistory, lessonFacts, pendingApproval, purchases,
  recordEvidence, scheduleTask, schoolCounts, sessionAccount,
} from "../../src/server/queries";

loadEnvConfig(process.cwd());
process.env.APP_ENV = "test";
process.env.CLOCK_MODE = "fixture";
process.env.MODEL_MODE = process.env.PAYMENTS_MODE = "fixture";

let schema: string | undefined;
const A = schoolFixture("A");
const B = schoolFixture("B");
const learner = { schoolId: A.schoolId, learnerId: A.primary.learnerId };

function isolated<T>(work: (client: PoolClient) => Promise<T>) {
  if (!schema) throw new Error("Missing disposable schema");
  return transaction(async client => {
    await client.query(`SET LOCAL search_path TO ${schema}`);
    return work(client);
  });
}

beforeAll(async () => {
  const config = getConfig();
  expect(config.APP_ENV).toBe("test");
  const db = await query("SELECT current_database() AS name");
  expect(db.rows[0].name).toBe(new URL(config.TEST_DATABASE_URL).pathname.slice(1));
});

beforeEach(async () => {
  const name = escapeIdentifier("run_" + randomUUID().replaceAll("-", ""));
  await query(`CREATE SCHEMA ${name}`);
  schema = name;
});

afterEach(async () => {
  if (schema) await query(`DROP SCHEMA ${schema} CASCADE`);
  schema = undefined;
});
afterAll(closePool);

it("rolls back a failed migration without losing the previous migration", async () => {
  await isolated(client => client.query("CREATE TABLE tasks (probe integer)"));
  await expect(migrate(isolated)).rejects.toMatchObject({ code: "42P07" });
  await isolated(async client => {
    const versions = await client.query("SELECT version FROM schema_migrations");
    expect(versions.rows).toEqual([{ version: 1 }]);
    expect((await client.query("SELECT to_regclass('cases') AS partial")).rows[0].partial).toBeNull();
  });
});

it("serializes concurrent migrations and skips them on rerun", async () => {
  const applied = await Promise.all([migrate(isolated), migrate(isolated)]);
  expect(applied.flat().sort()).toEqual(["001_domain.sql", "002_workflow.sql", "003_case_lifecycle.sql", "004_repair.sql", "005_agent_budget.sql", "006_workflow_runs.sql", "007_manager_review.sql", "008_monitor.sql", "009_course_admin.sql", "010_provider_scope.sql", "011_order_review.sql"]);
  expect(await migrate(isolated)).toEqual([]);
});

describe("seeded schools", () => {
  beforeEach(async () => {
    await migrate(isolated);
    expect(await isolated(seedFixtures)).toEqual(["school-A", "school-B"]);
  });

  it("detects drift without editing applied files or committing damaged history", async () => {
    const altered: typeof transaction = work => isolated(async client => {
      await client.query("UPDATE schema_migrations SET checksum = 'wrong' WHERE version = 1");
      return work(client);
    });
    await expect(migrate(altered)).rejects.toThrow("Applied migration 1");
    expect(await migrate(isolated)).toEqual([]);
  });

  it("keeps prior evidence and event order on repeated seeding", async () => {
    await isolated(async client => {
      await recordEvidence(client, A, { source: "worker", revision: "1", ref: "job-88", value: { failed: true } });
      await client.query("INSERT INTO case_events(school_id,case_id,kind,occurred_at) VALUES ($1,$2,'probe',$3)",
        [A.schoolId, A.caseId, getClock().now()]);
    });
    expect(await isolated(seedFixtures)).toEqual([]);
    await isolated(async client => {
      expect(await schoolCounts(client, A.schoolId)).toEqual({
        accounts: 4, orders: 2, lines: 2, payments: 2, enrolments: 0, webhooks: 1,
        jobs: 1, cases: 1, triggers: 1, events: 2, duplicates: 0,
      });
      expect(await schoolCounts(client, B.schoolId)).toMatchObject({ accounts: 3, orders: 1, duplicates: 0 });
      expect((await caseEvents(client, A)).map(e => e.sequence)).toEqual([1, 2]);
      expect(await caseEvents(client, { ...A, caseId: B.caseId })).toEqual([]);
      const facts = await client.query("SELECT observed_at, value FROM evidence WHERE school_id=$1 AND case_id=$2",
        [A.schoolId, A.caseId]);
      expect(facts.rows).toEqual([{ observed_at: fixtureClock.now(), value: { failed: true } }]);
    });
  });

  it("scopes identical prices and repeated labels by both tenant and learner", () => isolated(async client => {
    const rows = await purchases(client, learner);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      order_id: A.primary.orderId, order_ref: "order-88", line_ref: "line-88", title: "SQL Basics",
      cohort: "C", purchased_at: new Date("2027-01-14T06:30:00Z"), term_start: A.purchasedAt,
      term_end: new Date("2027-06-30T18:30:00Z"), amount_paise: 249900, paid_paise: 249900,
      currency: "INR", payment_currency: "INR", provider_payment_ref: "pay-88", status: "captured",
      captured: true, amount_refunded: 0, refund_pending: false, disputed: false, cancelled_at: null, has_risk: false,
    });
    const other = await purchases(client, { ...learner, learnerId: A.purchases[1].learnerId });
    expect(other).toMatchObject([{ order_ref: "order-89", paid_paise: 249900 }]);
    expect(await purchases(client, { ...learner, learnerId: B.primary.learnerId })).toEqual([]);
    expect(await purchases(client, { schoolId: B.schoolId, learnerId: B.primary.learnerId }))
      .toMatchObject([{ order_ref: "order-88", order_id: B.primary.orderId }]);
    expect(await jobHistory(client, learner, B.primary.lineId)).toEqual([]);
    expect(await jobHistory(client, learner, A.primary.lineId)).toMatchObject([{
      job_ref: "job-88", order_id: A.primary.orderId, course_id: A.courseId,
      payment_id: A.primary.paymentId, ack_http_status: 200, status: "failed",
    }]);
    expect(await currentPolicy(client, A.schoolId)).toEqual({
      version: 3, max_grants: 1, requires_confirmed_job_failure: true,
    });
    const lesson = await lessonFacts(client, learner, A.lessonId);
    expect(lesson).toMatchObject({ title: "Lesson 1", published: true, is_preview: false,
      prerequisite_id: null, enrolled: false, denied: false });
    expect(lesson?.release_at.getTime()).toBeLessThanOrEqual(+fixtureClock.now());
    expect(await lessonFacts(client, learner, B.lessonId)).toBeNull();
  }));

  it("rejects cross-school references and rolls back earlier writes", async () => {
    await expect(isolated(async client => {
      await scheduleTask(client, A, "rollback", 0);
      await client.query("INSERT INTO permission_overrides VALUES ($1,$2,$3,'probe')",
        [A.schoolId, A.primary.learnerId, B.lessonId]);
    })).rejects.toMatchObject({ code: "23503" });
    await isolated(async client => {
      const tasks = await client.query("SELECT id FROM tasks WHERE school_id=$1 AND kind='rollback'", [A.schoolId]);
      expect(tasks.rowCount).toBe(0);
    });
  });

  it("uses injected deadlines and scheduling while sessions expire on wall time", () => isolated(async client => {
    const clock = { now: () => new Date("2040-01-01T00:00:00Z") };
    const proposal = await client.query(`INSERT INTO proposals(school_id,case_id,policy_version,action,created_at)
      VALUES ($1,$2,3,'probe',$3) RETURNING id`, [A.schoolId, A.caseId, clock.now()]);
    await pendingApproval(client, A.schoolId, proposal.rows[0].id, 5000, clock);
    await scheduleTask(client, A, "probe", 1000, clock);
    const deadlines = await client.query(`SELECT a.deadline_at, t.run_at FROM approvals a
      JOIN tasks t ON t.school_id = a.school_id WHERE a.school_id=$1 AND t.kind='probe'`, [A.schoolId]);
    expect(deadlines.rows).toEqual([{ deadline_at: new Date(+clock.now()+5000), run_at: new Date(+clock.now()+1000) }]);
    await client.query(`INSERT INTO sessions(school_id,account_id,token_hash,created_at,expires_at)
      VALUES ($1,$2,'current',clock_timestamp(),clock_timestamp()+interval '1 hour'),
             ($1,$2,'expired',clock_timestamp()-interval '2 hours',clock_timestamp()-interval '1 hour')`,
    [A.schoolId, A.primary.learnerId]);
    expect(await sessionAccount(client, A.schoolId, "current")).toMatchObject({ account_id: A.primary.learnerId });
    expect(await sessionAccount(client, A.schoolId, "expired")).toBeNull();
    expect(await sessionAccount(client, B.schoolId, "current")).toBeNull();
  }));

  it("permits separate reports before matching and rejects a second open trusted entitlement", async () => {
    await expect(isolated(async client => {
      await client.query(`INSERT INTO cases(school_id,ref,learner_id,state,owner_id,reason,created_at,updated_at)
        VALUES ($1,'second',$2,'open',$3,'unverified_report',$4,$4)`,
      [A.schoolId, learner.learnerId, A.operatorId, fixtureClock.now()]);
      await client.query(`INSERT INTO case_triggers(school_id,case_id,learner_id,source,source_ref,report,received_at)
        VALUES ($1,$2,$3,'fixture','repeat','same report',$4)`,
      [A.schoolId, A.caseId, learner.learnerId, fixtureClock.now()]);
      expect(await schoolCounts(client, A.schoolId)).toMatchObject({ cases: 2, triggers: 2 });
      await client.query(`UPDATE cases SET trusted_order_line_id=$2, matched_at=$3
        WHERE school_id=$1 AND learner_id=$4`, [A.schoolId, A.primary.lineId, fixtureClock.now(), learner.learnerId]);
    })).rejects.toMatchObject({ code: "23505", constraint: "one_open_entitlement" });
  });

  const grant = `INSERT INTO enrolments(school_id,order_line_id,learner_id,course_id,cohort,term_start,term_end,granted_at)
    SELECT school_id,id,learner_id,course_id,cohort,term_start,term_end,$3
    FROM order_lines WHERE school_id=$1 AND id=$2`;

  it("allows exactly one concurrent original-term grant and keeps overrides independent", async () => {
    // Both transactions must hold separate connections before either attempts its insert.
    let waiting = 0;
    const barrier = Promise.withResolvers<void>();
    const attempt = () => isolated(async client => {
      if (++waiting === 2) barrier.resolve();
      await barrier.promise;
      return client.query(grant, [A.schoolId, A.primary.lineId, fixtureClock.now()]);
    });
    const results = await Promise.allSettled([attempt(), attempt()]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")?.reason).toMatchObject({ code: "23505" });
    await isolated(async client => {
      expect(await schoolCounts(client, A.schoolId)).toMatchObject({ enrolments: 1, duplicates: 0 });
      await client.query("INSERT INTO permission_overrides VALUES ($1,$2,$3,'deny')",
        [A.schoolId, learner.learnerId, A.lessonId]);
      expect(await lessonFacts(client, learner, A.lessonId)).toMatchObject({ enrolled: true, denied: true });
      expect(await lessonFacts(client, learner, A.lessonId, { now: () => A.termEnd }))
        .toMatchObject({ enrolled: false, denied: true });
    });
  });

  it("enforces scoped gateway, operation and inbox idempotency keys", async () => {
    await expect(isolated(client => client.query(`INSERT INTO webhook_events
        (school_id,provider_account,provider_mode,provider_event_ref,received_at)
      VALUES ($1,'fixture-gateway','fixture','evt-88',$2)`, [A.schoolId, fixtureClock.now()])))
      .rejects.toMatchObject({ code: "23505" });
    await expect(isolated(client => client.query(`INSERT INTO operations
        (school_id,case_id,operation_key,status,created_at)
      VALUES ($1,$2,'same','pending',$3),($1,$2,'same','pending',$3)`, [A.schoolId, A.caseId, fixtureClock.now()])))
      .rejects.toMatchObject({ code: "23505" });
    await expect(isolated(client => client.query(`INSERT INTO inbox_messages
        (school_id,case_id,learner_id,purpose,body,created_at)
      VALUES ($1,$2,$3,'probe','one',$4),($1,$2,$3,'probe','two',$4)`,
      [A.schoolId, A.caseId, learner.learnerId, fixtureClock.now()])))
      .rejects.toMatchObject({ code: "23505" });
  });
});
