# Trinetra · Local release handoff

Team Avid · Ayush Ranjan and Vidha Singh Chauhan

Use the [two-person script](DEMO.md) after one passing smoke run. Keep the machine private. No tunnel, public hosting, external checkout or paid model is needed.

## First checkout

Use Linux, Node 24 (see .nvmrc), pnpm 12.16.1, Docker Compose with PostgreSQL 16 or an existing local PostgreSQL server, and Chromium. From the repository root in Bash, on a **fresh** checkout only, generate local credentials without printing them.

```bash
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
node -e 'const fs=require("node:fs"),key=()=>require("node:crypto").randomBytes(32).toString("hex");fs.writeFileSync(".env",fs.readFileSync(".env.example","utf8").replace(/^(SESSION_SECRET|POSTGRES_PASSWORD)=$/gm,(_,k)=>k+"="+key()),{flag:"wx",mode:0o600})'
docker compose up -d --wait db
pnpm db:setup
```

The command refuses to overwrite .env. For an existing volume retain its password. Compose uses POSTGRES_PASSWORD on 127.0.0.1:5433. Without Compose, put your own loopback DATABASE_URL and TEST_DATABASE_URL in .env with distinct database names, e.g. trinetra_dev and trinetra_test. Run pnpm db:setup with CREATEDB permission or have the empty test database provisioned first. Grant CREATE on the test database for private schemas. Never point this at shared data. Ordinary installations outside this launcher need `pnpm db:migrate` for migration 011 before using the updated review checks.

## Two terminals

Stop other Next dev servers in this checkout. Use the same Node and working directory in both shells.

**Terminal 1**

```bash
pnpm demo:new
pnpm demo:start
```

New creates a random demo_ schema in TEST_DATABASE_URL with its own migrations, seeds, checkpoint tables, pending learner and two pre-staged examples. It leaves earlier schemas in place. Expect the schema name, zero pending migrations, mode line and four local links. Start owns Next dev on **http://127.0.0.1:3200** and one worker without an HTTP port. Wait for Next Ready and `Worker heartbeat | idle | database ready`.

**Terminal 2**

```bash
pnpm demo:doctor
pnpm demo:smoke
```

Doctor checks Node, the selected database and namespace, migration history and checksums, seeded roles and learner slot, local flags, fixture modes, fixed clock, due paid lesson, HTTP health/readiness, matching sign-in option and a worker PID with a heartbeat under ten seconds old. Expect `PASS · app ready · worker heartbeat current`. Smoke uses four isolated headless Chromium contexts. It prints elapsed milliseconds for setup and each segment and a final PASS with masked evidence. A failed run has no pass.json. A second smoke or live take needs a new namespace.

Use Ctrl+C in terminal 1. Expect `Worker stopped`. Repeat both terminal 1 commands and run only doctor before a **manual** take. If the database is down, start the existing service or correct the two local URLs. If port 3200 is occupied, stop the competing service first. After a hard kill, `demo:new` and `demo:start` automatically clear a stale `.trinetra-demo/lock` only after verifying the recorded PID is dead, the worker heartbeat is stale, and port 3200 is free; if an active process or port is detected, stop it cleanly first. Never drop a schema to fix a startup problem.

## What the demo runs

The launcher overrides APP_ENV=test, APP_ORIGIN=http://127.0.0.1:3200, CLOCK_MODE=fixture, ENABLE_DEMO_SIGN_IN=true, ENABLE_DEMO_CONTROLS=true, PAYMENTS_MODE=fixture and MODEL_MODE=fixture. It sets PGOPTIONS to the private schema, generates an ephemeral SESSION_SECRET and clears OPENAI_API_KEY and the Razorpay keys, secrets and checkout bindings listed in .env.example. Leave LLM_MODEL at gpt-5-mini. No key is needed. Time is 15 Jan 2027 at noon IST. The staged denial advances only its own CLI clock through +5s and +20s. Sessions and the manager’s five-minute wall deadline still expire in real time. [Provider options](PROVIDERS.md) are separate from this launcher.

School A has learner-17, learner-18, operator-A and manager-A. The actual rehearsal uses two new run-… learners. The local picker can sign anyone at the trusted keyboard into a different synthetic role. Learner and operator sessions cannot start scenarios or apply faults. Production and nonlocal requests fail the demo gate. Treat a local browser profile as a trust boundary.

The Next.js App Router binds an opaque session to a school. PostgreSQL stores case events, tasks, approvals and receipts. A separate worker leases tasks and runs LangGraph with PostgreSQL checkpoints. Deterministic policy checks eligibility. The grant transaction rechecks the line and course restriction and records one scoped operation. A fresh read reconciles a lost reply. The verifier checks the paid lesson as the learner, then rechecks before inbox delivery. A denied lesson goes to staff after retries. The incident monitor groups failed orders for individual review.

| Capability | Status |
| --- | --- |
| Tenant and role checks, worker, manager conflict, grant, protected SQL lesson and inbox | Real local app and database |
| Accounts, ₹2,499 capture, webhook 200, failed job, partial refund, timeout, model responses | Synthetic fixtures and simulated transport |
| Denied lesson and paused group | Pre-staged through worker tasks and three monitor tasks |
| Razorpay Test Mode and OpenAI | Optional, external calls untested in this rehearsal |
| Live payments, production identity, external message delivery, measured savings | Outside this release |

## HTTP contract used on stage

Same-origin JSON mutations require the session cookie and Origin. The demo sign-in form uses a login challenge. Learner reports and manager decisions require an Idempotency-Key. Use the UI to supply these.

| Request | Scope and result |
| --- | --- |
| GET /api/health and /api/ready | Liveness and database readiness, 503 if unavailable |
| POST /api/cases | Learner sends message of 1–2000 trimmed characters and optional courseHint. 202 returns caseId and statusUrl |
| GET /api/cases/{id} and /api/cases/{id}/events?after=0 | Scoped status and incremental events |
| GET /api/inbox and GET /learn/{courseId}/{lessonId} | Learner messages and permission-checked HTML |
| GET /api/ops/cases/{id} and GET /api/ops/approvals | Staff case projection and manager reviews |
| POST /api/ops/approvals/{id}/decision | Manager sends action APPROVE or DECLINE, expectedVersion and reason. Stale review returns 409 |
| POST /api/demo/runs and POST /api/demo/runs/{id}/faults | Local manager in disposable schema sends scenario REFUND_WHILE_WAITING then fault REFUND. Expect 201 then 200. Wrong role returns 403 |

## One-minute fallback

Before presenting, open the original PNGs in the **same** passing folder printed by smoke, `.trinetra-demo/demo_<run>/`. Verify pass.json is present. These private files stay on the rehearsal machine. A fresh checkout must run smoke to generate them. If none are available, describe the limitation and skip the proof claim.

- **0–12s** Say “These are screenshots from a passing local fixture run.” Show 01-locked and 02-evidence. Explain delivery and the failed job.
- **12–32s** Show 03-recovery, 04-proof, 05-inbox and 06-lesson. Read the single grant and receipt, then point to the SQL.
- **32–48s** Show 07-review and 08-refusal. A simulated refund invalidated review. Zero grants.
- **48–60s** Label 09-prestaged-denial and 10-prestaged-incident as pre-staged. Point to the owner and individual follow-up. End with the comparison plan in the script. No live action or measured savings are implied.
