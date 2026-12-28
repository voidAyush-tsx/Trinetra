# TRINETRA build state

**Step 16 · 2026-12-28.** Complete Product Design, UI/UX and Frontend Engineering Overhaul. See [UI-AUDIT.md](UI-AUDIT.md), [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md), [FRONTEND-ARCHITECTURE.md](FRONTEND-ARCHITECTURE.md), and [UI-TEST-REPORT.md](UI-TEST-REPORT.md). No commits, pushes, deployments, cloud changes, or external calls were made.

## Frontend overhaul & design system

- **Design system & brand identity:** Self-hosted Geist & Geist Mono variable `.woff2` fonts in `public/fonts/` (Indian Rupee `₹` + tabular numbers, zero external font requests), semantic colour and motion tokens in `src/app/globals.css`, scalable `src/app/icon.svg` favicon, `lucide-react` icons, `clsx` + `tailwind-merge` (`src/lib/cn.ts`), and reusable primitives under `src/components/ui/` (`brand.tsx`, `badge.tsx`, `alert.tsx`, `copy-button.tsx`, `breadcrumbs.tsx`, `empty-state.tsx`).
- **Shell, navigation & live updates:** Skip-to-content link, role-aware top navigation with role badges, branded `src/app/not-found.tsx`, refined `error.tsx`/`unavailable.tsx`/`loading-link.tsx`, and upgraded `src/app/live.tsx` (`useTransition` refresh + manual retry control on disconnect). Protected routes intentionally omit streaming `loading.tsx` to preserve exact HTTP 404 status codes.
- **Learner & demo experience:** Role-aware Home (`/`), structured Demo launcher (`/demo`, `controls.tsx`) with environment bar and one-click learner link copy, elevated SQL Basics dashboard (`/learn`, `course.tsx`), server-only syntax-highlighted SQL lesson with Copy SQL (`/learn/[courseId]/[lessonId]`), support form with live character counter and status-badged history (`/support`), 6-stage backend-mapped `ResolutionTracker` + one-time `VerifiedSealOnce` (`/support/[id]`), and timestamped verified Secure Inbox (`/inbox`, `src/server/inbox.ts` extended with `deliveredAt` and `caseRef`).
- **Operations, approvals & incidents:** High-priority incident pause alert banner, filter tabs with authorized counts, and client-side search/sort (`src/components/operations/case-queue-client.tsx`) on `/ops`; structured Investigation Summary, highlighted Lost-Response Recovery callout, Agent vs Service timeline differentiation, and hex-safe Repair Receipt on `/ops/cases/[id]`; polished Manager decision form (`decision.tsx`) and review queue/history (`/ops/approvals`); structured Incident view (`/ops/incidents/[id]`); safe stale-lock verification in `scripts/demo.ts`.

## Step 16 checks

**PASS** with Node v24.24.0 (`/tmp/trinetra06/node_modules/.bin`), pnpm 12.16.1, PostgreSQL 16 (`127.0.0.1:5433`), Playwright Chromium, and Docker BuildKit:

- `pnpm lint` — 0 errors, 0 warnings.
- `pnpm typecheck` — clean (`next typegen && tsc --noEmit`).
- `pnpm test` — 129 / 129 unit tests passed (9 files).
- `pnpm test:integration` — 111 / 111 isolated PostgreSQL tests passed (11 files).
- `pnpm test:acceptance` — 18 / 18 variants covering 14 / 14 acceptance cases passed.
- `pnpm test:e2e` — 10 / 10 Playwright tests passed (all 8 existing + 2 new responsive/a11y/ops-search specs across all 9 required viewports from 320×568 to 1920×1080).
- `pnpm build` — Next.js 16.5.3 Turbopack production build succeeded in 2.9s.
- `pnpm demo:new`, `demo:start`, `demo:doctor`, `demo:smoke` — passed in 16.96s (`demo_c546ad55c99b45d3a82d0695b4a4c5ae`, 10.735s actions excluding setup).
- `docker build -t trinetra:private-local .`, `python3 scripts/staging-smoke.py`, `python3 scripts/check-secrets.py --image` — passed (0 secret matches across 171 working files and 645 Next build files; private staging gate preserved).
- **Visual review:** Two full screenshot passes captured in `.trinetra-ui-review/` (excluded from Git and Docker) and inspected visually across desktop, tablet, mobile, verification, and error states.

**BLOCKED** · None.  
**NOT RUN** · Spoken two-person rehearsal, external providers, cloud deployment, manual screen-reader certification, and production real-user Web Vitals.

---

**Step 15 · 2026-12-28.** [Private staging design, approvals, cost model and rollback](../DEPLOYMENT.md). **No cloud resources were created.** No deployment, image publication, IAM change, customer contact, external provider test or financial transaction. Keep all application traffic blocked pending account mapping and isolation review.

## Private image and runtime

- Dockerfile and .dockerignore build a single non-root Node 24.24.0 bookworm-slim image by digest with pnpm 12.16.1. package.json and pnpm-lock.yaml pin OpenTelemetry API 1.9.0 and trace SDK 2.12.2. tsx 4.23.16 is needed at runtime.
- scripts/{entrypoint.sh,web.mjs,staging.ts,database.ts} separate web, bounded worker and one-off migration. src/server/{config,local,db,migrations,cases,repair}.ts, src/worker/main.ts and src/workflow/checkpoint.ts enforce the hosted boundary, verified TLS, migration history, system time and paused grants. The web listener allows only GET health and readiness. Staging is synthetic and inaccessible to end users.
- src/server/{telemetry,case-api}.ts, src/app/api/{health,ready}/route.ts and src/workflow/{nodes,tasks}.ts add allowlisted OpenTelemetry spans and JSON stdout. scripts/{staging-smoke,check-secrets}.py and tests/unit/staging.test.ts cover the local package and safety checks.

## Checks

**PASS** with Node 24 selected (temporary local PATH prefix /tmp/trinetra06/node_modules/.bin). Commands from the repository root:

```bash
export NEXT_TELEMETRY_DISABLED=1
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
export MODEL_MODE=fixture PAYMENTS_MODE=fixture OPENAI_API_KEY='' RAZORPAY_KEY_ID='' RAZORPAY_KEY_SECRET='' RAZORPAY_WEBHOOK_SECRET=''
export LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false
pnpm test:integration
pnpm test:e2e
docker build -t trinetra:private-local .
python3 scripts/staging-smoke.py
python3 scripts/check-secrets.py --image
```

- 129 unit, 111 isolated PostgreSQL integration and 8 Playwright tests passed. Existing browser coverage killed the worker after a committed grant and resumed with a single effect. Integration and browser tests preceded the packaging-only tsx dependency move. Lint, typecheck, unit and image checks passed after that fix.
- A first attempt used cached packages after slow registry transfers. An automatic approval review usage limit temporarily blocked the Docker smoke test. After review became available, the test exposed missing production tsx. Moving the same version into runtime dependencies and rebuilding with the ordinary frozen Docker build fixed startup. Local offline pnpm metadata was missing after the environment restart. The final frozen install refreshed public metadata and passed.
- Built the Next.js production bundle inside Docker. An isolated internal network and ephemeral PostgreSQL 16 TLS database exercised the configured port 8891. Hosted demo and clock overrides failed startup. Protected and demo routes returned 404. Health returned 200, readiness went 503 before migrations, 200 after migration replay and 503 after DB shutdown. Liveness stayed 200. Two empty drains exited normally. Web SIGTERM exited 0. No sensitive runtime values appeared in the captured logs. The scanner found zero matches in the tracked tree and image output including 580 Next files. This is a bounded check for known values and common patterns.
- **Manual verification** with `docker image inspect trinetra:private-local --format '{{.Id}} {{.Config.User}} {{.Config.Entrypoint}} {{.Config.Cmd}}'` confirmed local image sha256:9e3212ef12e054178536513ac797f2fbfba9359dfd3c7e30d3e7b72039adb516, user node, /bin/sh scripts/entrypoint.sh and default web command. No temporary smoke containers or test network remained.

**BLOCKED** · No remaining local acceptance blocker. Hosted user access stays intentionally closed.

**NOT RUN** · Hosted deployment, provider calls, separate managed DB roles, live scheduled work, IAM, cloud alerts, backups, retention enforcement, production identity mapping, cost or latency measurement. Smoke used one disposable DB owner. The staged image never granted access. The local browser and integration tests exercised synthetic grants.

---

**Step 14 · 2026-12-28.** [Judge setup and private fallback](README-DEMO.md) · [Three-minute script](DEMO.md).

## Local rehearsal

- package.json and scripts/demo{,-smoke}.ts add schema creation, service supervision, doctor and a four-context browser check. .gitignore excludes the private .trinetra-demo directory. Each passing folder holds ten original PNGs and pass.json. No shared reset.
- db/migrations/011_order_review.sql, src/server/{demo-faults,cases,repair}.ts and tests/integration/persistence.test.ts isolate the review restriction to the refund scenario’s purchase. Both the decision and locked recheck include it. Apply migration 011 before reusing an older app database. The launcher migrates its new schema itself.
- src/server/repair.ts records the simulated timeout recovery only after a new transaction matches the committed operation and enrolment. src/server/activity.ts and src/app/ops/cases/[id]/page.tsx show correlated evidence, receipt counts and the verified lesson check.

**PASS** on Node 24.24.0, pnpm 12.16.1 and local PostgreSQL 16. Used `export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1` here. With Node 24 selected, run `pnpm demo:new` then `pnpm demo:start` in terminal 1. In terminal 2 run `pnpm demo:doctor` then `pnpm demo:smoke`. Stop with Ctrl+C. The harness sent SIGTERM to the supervisor and observed worker shutdown. Repeat with a new schema. The initial doctor check mistook a React text separator for a missing learner. The corrected check verifies the actual account option.

| Browser segment, measured seconds | Run 1 | Run 2 |
| --- | ---: | ---: |
| Contexts, sign-in and controls | 10.015 | 9.557 |
| Locked course through operator evidence, including worker closure | 3.879 | 4.194 |
| Inspect recovery and receipt, open inbox and lesson | 1.217 | 1.509 |
| Restricted report, refund, conflict and staged denial | 7.365 | 6.154 |
| Staged incident and three record checks | 2.342 | 2.413 |
| Actions excluding setup | 14.803 | 14.270 |
| Including browser setup | 24.818 | 23.827 |

These timings include screenshot capture and exclude service startup, fixture staging and spoken narration. The first pass preceded the final receipt row ordering, conditional proof link and pinned learner selection. Run 2 includes those changes.

| Private folder under .trinetra-demo | Case / operation / receipt suffixes | Billing / course admin | Paused reviews |
| --- | --- | --- | --- |
| demo_be2befabe19541c296fdda32f866a387 | c6-f94 / f2deea5e / 68804ac6 | 95-ef2 / e6-c94 | f6-ac9, 70-b6a, 9a-8cb |
| demo_448047f3f4064b108839e859ee518c83 | b5-0e0 / a4cd2c40 / a46f58c4 | c2-ca3 / 24-6ed | eb-449, 7a-bad, 12-f0b |

Both runs confirmed one recovered operation, one original-term enrolment, two allowed probes, one accepted notice and CLOSED. The protected SELECT appeared only after access. Manager approval after a synthetic partial refund returned 409 with zero grants or notices. The pre-staged denial had one enrolment and zero notices. Each incident review had zero operations, grants and notices. Learner and operator sessions had no scenario panel and returned 403 on both manager POSTs. The trusted local sign-in picker itself permits switching roles.

**Manual check** · Inspected run 2’s 04-proof.png against pass.json. Grant a4cd2c40 and receipt a46f58c4 match the displayed 1 / 1, original term, Allowed and CLOSED. To check interactively, use a new learner link and open Lesson 1 from the delivered inbox message.

**PASS** · `pnpm lint`, `pnpm typecheck`, `pnpm test` (111), `pnpm test:integration` (111), `pnpm test:acceptance` (18 variants, 14/14), `pnpm test:e2e` (8), `pnpm build`. Acceptance ran in a temporary source copy to preserve tracked reports. Its pnpm preflight warned about the temporary store and ignored esbuild script. Vitest completed successfully. The initial build sandbox denied the pnpm store lock and Turbopack process port. The permitted local retry reused cached dependencies and passed.

**BLOCKED** · No remaining local check. **NOT RUN** · Spoken two-person timing, external providers, production deployment and pilot measurement. Payment, model and fault inputs were synthetic. No real financial action.

---

**Step 13 · 2026-12-28.** [Provider setup and rollback](PROVIDERS.md)
covers the four independent mode combinations and official references.
The default remains fully local. No later step started.

## What changed

- .env.example, src/server/config.ts and src/server/adapters/{razorpay,
  payments,shared,risk,jobs}.ts bind Test Mode to the configured School A
  checkout and original line. src/domain/{evidence,policy}.ts and
  src/server/{investigate,cases,repair,verify,outbox}.ts preserve unknown
  financial fields and enforce billing review. A pending fixture repair
  cannot proceed after the switch to Test Mode.
- db/migrations/010_provider_scope.sql, src/app/api/webhooks/razorpay/route.ts,
  src/server/monitor.ts and src/worker/main.ts authenticate the raw delivery,
  deduplicate and durably queue the read. Test and fixture tasks are isolated.
- src/agents/provider.ts and src/server/agent-controller.ts keep the pinned
  OpenAI SDK, narrow synthetic scope, strict Responses output, disabled storage
  and bounded calls. src/server/{activity,ops}.ts and src/app/{layout,
  demo/page,ops/cases/[id]/page}.tsx label read-only payment checks, display
  safe errors and aggregate reported model usage, timing and fallback reasons.
- tests/unit/{agents,config}.test.ts, tests/integration/{agents,persistence,
  razorpay}.test.ts and vitest.config.mts cover provider contracts with mocks.
  scripts/offline-check.py and package.json add Linux loopback-only testing.
  The acceptance run regenerates reports/acceptance.{json,md}.

## Run commands

The temporary Node runtime was missing and the offline npm cache had no
copy. Restored it outside the repository. Existing installed packages
include openai 7.82.1. No new application dependency.

```bash
npm install --no-audit --no-fund --prefix /tmp/trinetra06 node-linux-x64@24.24.0
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
docker start trinetra-db-1
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm exec vitest run tests/integration/razorpay.test.ts
pnpm typecheck
pnpm lint
pnpm test
pnpm check:offline
git diff --check a0c46ab
git diff --cached --check
```

The isolated command starts the existing check pipeline after verifying
that only loopback exists. It relays PostgreSQL over a private Unix socket
to local port 5433. The host runtime installation and official documentation
lookups were separate from the isolated checks.

**PASS** Migration 010 applied to both local databases. The final
`pnpm check:offline` passed lint, typecheck, 111 unit tests, 111 PostgreSQL
integration tests, 14/14 acceptance cases across 18 variants, eight
Playwright tests and the production build. The isolated rerun included
all 12 Razorpay contract tests, mocked SDK structured output, model budget
and fallback checks. Early diagnostics tests exposed missing evidence
references when no policy was effective. Fixed the hold projection.
An earlier offline run loaded the previous command before the queued
mode-switch change. The complete rerun used the updated code.

**Manual verification performed** Started the production server inside a
loopback-only namespace, checked health and posted an empty fixture webhook.
Health returned ok and the webhook returned HTTP 404. Stopped the process.
Equivalent commands inside the namespace with loopback enabled are below.

```bash
PAYMENTS_MODE=fixture MODEL_MODE=fixture node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3193
curl -fsS http://127.0.0.1:3193/api/health
curl -sS -o /dev/null -w "%{http_code}" -X POST http://127.0.0.1:3193/api/webhooks/razorpay
```

**BLOCKED** No configured controlled checkout IDs, Razorpay credentials or
OpenAI project key. The smallest repair is to supply the matching values
privately in the local environment and opt in only to the intended mode
as described in PROVIDERS.md. No application test used external APIs.

**NOT RUN** Actual Test Mode lookup or webhook delivery, paid model
inference, account-specific model availability and live pilot operations.
No public server, tunnel or deployment was created.

## Previous handoff

**Step 12 · 2026-12-27.** Read [the contract](TRINETRA.md) before continuing.
This handoff covers synthetic acceptance and the pilot protocol only.

## Acceptance and reporting

The repository had no trinetra-kit/tests/cases.json. The equivalent test-only
specification lives in tests/acceptance/cases.json. Each Vitest example
starts from the existing migrated two-school fixture in a new random
PostgreSQL test schema. tests/acceptance/exercise.ts applies patches and
runs the actions without receiving expected outcomes. The normal controller,
worker tasks, payment and lesson readers, manager ledger, monitor and
delivery service run against that schema. Case 02 exercises a mismatched
session at the controller and checks the other learner's API denial.

tests/acceptance/acceptance.test.ts compares observed records to the
specification and checks grant scope, original term, ordered events, review
actor and role, access proof and delivery receipt. It regenerates
[Markdown](../reports/acceptance.md) and [JSON](../reports/acceptance.json)
on each run. Every variant within an ID must pass. Incomplete IDs, wrong
grants, duplicates and false closures prevent a demo pass. References are
masked correlations within the run. Disposable schemas are removed after
each test. No existing demo evidence is deleted.

The duplicate test releases concurrent submissions and events at one
barrier. For restart recovery tests/e2e/crash-worker.ts now accepts the
isolated acceptance schema as well as the browser schema. The worker dies
at the post-commit callback. The test observes its exit and reads the grant
before expiring the abandoned lease locally. Playwright also exercises
real lease recovery. tests/e2e/access.spec.ts now checks the reopened mobile
view against the original operation, receipt and ordered reply history.

Migration 009_course_admin.sql extends the handoff queue constraint.
src/domain/transitions.ts and src/server/outbox.ts route persistent probe
failure to course admin. tests/integration/persistence.test.ts checks the
new migration history. src/server/portal.ts and src/app/support/[id]/page.tsx
show the scheduled date in India time using the owned line and lesson.
package.json adds the acceptance and combined check commands. No new
dependencies. [PILOT.md](PILOT.md) predefines the three-arm comparison,
measurement denominators, safety criteria and 30% staff-time target.

## Commands

Use the local PostgreSQL 16 service, configured loopback development and
test URLs, Node 24.24.0, pnpm 12.16.1 and the installed Chromium. The
temporary Node path below is specific to this workspace.

```bash
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm test:acceptance
pnpm typecheck
pnpm lint
pnpm check
git diff --check a0c46ab
git diff --cached --check
```

The combined check runs lint, typecheck, unit tests, integration tests,
acceptance, Playwright and production build in sequence. Run
`pnpm test:e2e` alone to repeat only the browser suite.

**PASS** Migration 009 applied in both local databases. The final
`pnpm check` passed lint, typecheck, 108 unit tests, 98 PostgreSQL
integration tests, 18 acceptance variants covering 14/14 IDs, eight
Chromium tests and the Next.js production build. Repeated acceptance runs
started clean. Zero wrong grants, duplicate grants or false closures.
An initial browser run matched both the pause-lift heading and the Next.js
route announcer. Narrowing the assertion to the heading resolved it.

**Manual verification performed** Inspected the private 390px screenshot
after a same-issue reply. It showed the pending check and reply confirmation
without a stale success link. The browser test also confirmed one original
operation, one receipt, the ordered close/reopen/reply events and EXPLAINED.

**BLOCKED** None. **NOT RUN** Real customer or provider operations, a live
pilot or deployment. The 30% reduction is a target. Staff minutes and all
pilot results remain unmeasured. No later step started.

## Previous handoff

**Step 11 · 2026-12-27.** Read [the contract](TRINETRA.md) before continuing.
Only synthetic fixtures were used. The provider endpoint remains disabled.

## Order monitoring and fault scenarios

Migration 008 adds the monitor queue, school cursor, order detections, incident
ownership, group interlock and local run bindings. Internal fixture ingestion
accepts only an isolated test schema. The scoped event and task commit
together. Both the inbox and scan re-read payment details, risk, access,
lesson rules and job history. Neither creates a workflow task or sends a notice.

In local fixture mode the worker scans pilot School A every five minutes.
It revisits 48 hours of purchases, including orders without events. Pages
of 25 use a stable purchase-time and ID cursor, five seconds between pages
and one monitor task per worker per second at most. Reads have a three-attempt
budget with five and ten second retries. The grace period is two minutes
after capture. Fixed-clock tests call scan(schoolId,true) explicitly and
advance fixtureClock for delayed checks. Session expiry stays on wall time.

A new monitor case is a private support handoff. A matching authenticated
report reopens that same case through fresh investigation. Three distinct
orders with correlated failures within ten minutes for one school, course
and job version pause grants. The command rechecks under lock. A manager
must acknowledge review and give a reason to lift the pause. Lifting queues
nothing. Each learner must still qualify independently.

## Local presenter and manual verification

With local PostgreSQL running and .env configured, run `pnpm demo:namespace`.
Copy its printed export into **both** terminals. It creates a new empty
demo schema in the test database and leaves previous runs intact.

1. Start `pnpm demo` in terminal one, then `pnpm worker` in terminal two.
2. At /demo sign in as manager-A, return to /demo and choose three failures.
   The footer shows fixture time. At /ops open the pause and inspect the
   three individual case links, HTTP acknowledgements, job times and owner.
   Confirm there are no grants. Review and lift with a reason.
3. For a single learner scenario copy the learner link into a private
   browser window. Sign in there and report the lock. Keep the manager
   page open to repeat a report or apply expiry or refund during review.
   The other initial scenarios simulate a failed job after HTTP 200,
   lost response, lesson block, pending payment, partial refund or inbox
   failure. Each run has its own synthetic deployment version.

## Step 11 files and checks

- db/migrations/008_monitor.sql, src/server/{monitor,incidents,investigate,
  adapters/school,cases,repair,case-api,activity,ops,portal,inbox}.ts,
  src/worker/main.ts and src/app/ops/{page,incidents/[id]/page}.tsx
- src/server/{demo-faults,auth-request,sessions}.ts, src/app/demo/{page,controls}.tsx,
  src/app/api/demo/runs/route.ts and [id]/faults/route.ts, package.json,
  scripts/demo-namespace.ts and playwright.config.ts
- tests/integration/{persistence,monitor,faults}.test.ts, tests/unit/presenter.test.ts,
  tests/e2e/access.spec.ts and docs/BUILD-STATE.md

The offline Node cache was empty. Restored the temporary runtime with npm.

```bash
npm install --no-audit --no-fund --prefix /tmp/trinetra06 node-linux-x64@24.24.0
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
docker start trinetra-db-1
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm db:migrate
pnpm demo:namespace
pnpm exec vitest run tests/integration/monitor.test.ts
pnpm exec vitest run tests/integration/{faults,monitor}.test.ts
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm test:e2e --grep 'three-order pause'
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= OPENAI_API_KEY= pnpm build
git diff --check 36ae99b
git diff --cached --check
```

**PASS** Migration 008 on both local databases and zero changes on repeat,
namespace creation, typecheck, lint, 108 unit tests, 98 PostgreSQL integration
tests, 8 Chromium tests, the focused incident browser rerun and production
build. Initial parallel integration run timed out on concurrent migration
at five seconds. The final script caps test workers at three without changing
any timeout. Two scans yielded three private reviews, one incident, zero
grants and no duplicate cases. Separate tests covered acknowledged and absent
webhooks, the School B boundary, delayed refunds, group pause at execution,
a ten-minute outlier, manager-only lift and production/hosted guards.

**BLOCKED** None. **NOT RUN** Live provider calls, public deployment, a
five-minute wall-clock soak or a separate human walkthrough. Browser tests
used the real local worker and simulated sources. No later step started.

## Previous handoff

**Step 10 · 2026-12-27.** Read [the contract](TRINETRA.md) and the next
numbered prompt before continuing. No later step started.

## Local school portal

Use the existing local environment, Node 24.24.0, pnpm 12.16.1, PostgreSQL
16 and Next.js 16.5.3. No new package dependency or migration. With the
fixture database configured, start these in separate terminals.

1. `pnpm demo` migrates, seeds missing schools and starts the loopback server.
2. `APP_ENV=test CLOCK_MODE=fixture MODEL_MODE=fixture PAYMENTS_MODE=fixture pnpm worker`
   runs the existing graph in the same test database.
3. `pnpm demo:views` opens /demo in two separate Playwright contexts,
   creates a fresh learner and signs the other window in as operator-A.
   A desktop and matching Chromium are required. Alternatively use
   **Start new learner run** at /demo and open /demo in a separate private
   browser for staff. The manager picker still supports Step 09 reviews.

Each fresh run has its own synthetic learner, purchase, payment and
correlated job failure. It shares School A's policy, course, staff and queue.
Prior cases and receipts remain in the database. The fixture clock stays
fixed. Only the original locked-course scenario is offered for fresh runs.
No fault endpoints or public presenter controls were added.

## Step 10 files

- package.json, scripts/demo-views.ts, src/app/demo/page.tsx and
  src/server/{auth-request,fixtures,sessions}.ts handle local sign-in and
  separate sessions. The staff context never passes cookies to the learner.
- src/app/{layout,page,navigation,loading-link,error,live}.tsx and globals.css
  provide portal navigation, colours, focus, reduced motion and live updates.
  Pending links preserve protected-route 404 responses. Case pages use
  /events?after=sequence and refresh server data only for higher sequences.
  Hidden pages pause. Failures back off from 1.5 seconds to 30 seconds.
  Terminal cases stop polling and revalidate on return.
- src/app/learn/{course,page}.tsx, the protected lesson-body.tsx,
  src/app/support/{page,request-form,[id]/page}.tsx, src/app/inbox/page.tsx
  and src/server/{portal,case-api,inbox}.ts bind orders and requests to the
  authenticated learner. Session storage retains only the retry key and a
  payload digest. Identical retries resolve to the existing report or reply.
  Success requires fresh checks and a delivered receipt.
- src/app/ops/{page,approvals/page,cases/[id]/page}.tsx,
  src/app/api/ops/queue/route.ts and src/server/{activity,staff,ops}.ts
  use a school-wide event count for queue updates, scoped event sequences
  for case detail and one receipt from payment, operation, enrolment,
  permission proof and delivery records. The receipt labels the last lesson
  proof separately from current enrolment. Review history has no actions.
- tests/e2e/access.spec.ts and tests/integration/repair.test.ts cover
  two-context delivery, retries, history, stale confirmation and access.

## Step 10 checks

The earlier temporary runtime was missing. Restored it from the local
npm cache and started the existing stopped PostgreSQL container. The desktop
browser installation used Playwright's Linux fallback build. Run the
launcher check while the browser suite's temporary server is on port 3100.

```bash
npm install --offline --no-audit --no-fund --prefix /tmp/trinetra06 node-linux-x64@24.24.0
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
docker start trinetra-db-1
pnpm exec playwright install chromium --no-shell
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e --grep 'isolated learner'
pnpm test:e2e --grep 'declined and stale'
TRINETRA_AUTO_TEST=1 pnpm test:e2e
pnpm test:e2e
APP_ORIGIN=http://127.0.0.1:3100 pnpm demo:views --check
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= OPENAI_API_KEY= pnpm build
git diff --check 00d98e2
git diff --cached --check
```

**PASS** Lint, typecheck, 107 unit tests, 79 PostgreSQL tests, seven
browser tests in each of the automatic and manager runs, the desktop
launcher check, production build and whitespace checks. The final
focused browser run passed with the screenshot caret left unchanged,
without the earlier Playwright-induced hydration warning. Link-level
loading preserved anonymous and wrong-role 404s.

**Manual verification** Inspected private 390px and 1440px screenshots.
The locked course showed the learner's ₹2,499 order and original dates.
The narrow case stacked its receipt under the timeline. After reload
the verified link led to Lesson 1 and the SQL query was readable without
horizontal clipping. Captures live in owner-only temporary directories
outside the repository.

The browser test dropped a real HTTP 202 response and retried with the
same key. One trigger persisted. A simulated poll failure recovered from
the same sequence. The worker processed the report and reopening cleared
the success state. A declined proposal and a synthetic refund conflict
both appeared in history without actions. Neither case granted access.

**BLOCKED** None for local acceptance.

**NOT RUN** External providers, financial operations, customer contact,
deployment and a full screen-reader audit. Agents and payments were
fixtures. PostgreSQL, the workflow, permissions, inbox and browsers were
local working services. No later fault API was used.

## Archived Step 09 handoff

**Step 09 complete · 2026-12-27.** Read [the contract](TRINETRA.md)
before continuing. No later step started.

## Manager review

- db/migrations/007_manager_review.sql freezes the learner, course, line,
  original term, reason, policy rules and five-minute deadline alongside the
  existing evidence revision and case version. The earlier of application
  time and PostgreSQL wall time wins, including with a frozen fixture clock.
  Prior proposals without a frozen scope cannot authorise a grant.
- src/workflow/{graph,nodes,tasks}.ts reuse the proposal for a paused
  version and wake expired reviews. src/server/{cases,repair,reviews}.ts
  recheck the authoritative ledger, ownership, policy and fixture facts.
  A manager decision, keyed response, event and task wake-up commit
  together. The winning approval is consumed inside the grant transaction.
  Changed low-risk facts require a new decision. A refund invalidates
  authority and assigns billing. Declines assign support.
- src/app/api/ops/ route handlers implement GET /api/ops/approvals,
  GET /api/ops/cases/[id] and POST /api/ops/approvals/[id]/decision.
  The decision ID is the approval ID. Send a same-origin manager session,
  JSON, an Idempotency-Key and exactly action (APPROVE or DECLINE),
  expectedVersion (case version) and reason (1–500 trimmed characters).
  The session cookie is SameSite Strict. The server requires the configured
  Origin and a custom header. A conflicting key or stale proposal returns
  409. A replay with the same key and body returns the original result.
- src/server/{case-api,ops,staff,inbox}.ts, src/app/learn/page.tsx and
  src/app/ops/{page.tsx,decision.tsx,approvals/page.tsx,cases/[id]/page.tsx}
  separate learner references, staff handoffs and manager controls. A
  countdown is informational. After a decision the page reloads server
  state. Use Refresh case to check later worker progress.
- tests/integration/{reviews,persistence}.test.ts and tests/e2e/access.spec.ts
  use disposable PostgreSQL schemas. The ordinary seed remains unrestricted.
  The default browser test restricts its own copy of SQL Basics. The
  TRINETRA_AUTO_TEST switch only selects the original browser scenario.

## Reproduce Step 09

Node 24.24.0, pnpm 12.16.1, Next.js 16.5.3 and local PostgreSQL 16.
No new dependencies. For the existing fixture demo use `pnpm demo` in one
terminal and `APP_ENV=test CLOCK_MODE=fixture PAYMENTS_MODE=fixture MODEL_MODE=fixture pnpm worker`
in another. Sign in at /demo as manager-A and open /ops/approvals.
Use the browser test below for a reproducible restricted case without
changing any saved demo evidence.

```bash
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm db:migrate
pnpm exec vitest run tests/integration/{workflow,repair,cases,persistence}.test.ts
pnpm exec vitest run tests/integration/reviews.test.ts --reporter=verbose
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
TRINETRA_AUTO_TEST=1 pnpm test:e2e
pnpm test:e2e
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= OPENAI_API_KEY= pnpm build
git diff --check ab3e408
git diff --cached --check
```

**PASS** Migration 007 applied once per local database, then zero on
repeat. Lint, typecheck, 107 unit tests, 77 PostgreSQL tests, five browser
tests in each mode, production build and whitespace checks passed. The
ten focused review tests are part of the 77. They include concurrent
managers, key replay, role and tenant denial, declines, both clocks, policy
changes, refunds before and after acceptance, changes at the final write,
and a masked billing handoff with a separate learner projection.

**Manual verification** Inspected the browser run’s HTTP trace. The
worker stopped with the proposal pending. The manager page showed approved
after the click. The restarted worker produced review_decision →
investigating → decided → executing → verifying. After a forced process
exit following commit, recovery reached notice_pending and closed. The
browser assertions confirmed one original-term enrolment, the same
operation ID, a delivered receipt and the protected lesson marker.

**BLOCKED** None for local acceptance.

**NOT RUN** Live providers, customer contact, financial operations and
deployment. Both flows used simulated agents and synthetic payment records.
The worker, database, browser and graph checkpoints were real local services.

## Archived Step 08 handoff

**Step 08 complete · 2026-12-27.** Read [the contract](TRINETRA.md)
before continuing. No later step started.

## Durable workflow

- package.json and pnpm-lock.yaml pin @langchain/langgraph 1.8.2,
  @langchain/langgraph-checkpoint-postgres 1.2.0 and @langchain/core 1.5.7.
  The worker sets up PostgreSQL checkpoints in the active schema.
- db/migrations/006_workflow_runs.sql and src/workflow/{graph,state,nodes,
  routing,checkpoint,tasks}.ts give each run a server-generated task UUID
  as its thread. The graph reconciles application records before resuming.
  Checkpoints omit complaint text and credentials. Recursion is capped at
  24 steps and investigations at six passes. Review saves a proposal before
  interrupting. Internal resumeReview requires a stored, current manager
  approval. Reinvestigation and execution revalidate eligibility.
- src/worker/main.ts, src/server/{lease,db,cases,outbox,agent-controller}.ts
  and src/agents/investigator.ts connect the existing agents and repair
  paths. Claims skip locked rows. Database wall time governs 12-second
  leases renewed every four seconds. Lease and version checks fence commits.
  The application clock controls due times, including 1–60 second error
  backoff. A fixed demo clock must advance for delayed jobs to become due.
- src/server/case-api.ts and route.ts under src/app/api/{cases,cases/[id],
  cases/[id]/events,cases/[id]/replies,inbox} expose scoped projections.
  POST /api/cases takes a same-origin learner session, Idempotency-Key
  and JSON with message and optional courseHint UUID. Poll the returned
  statusUrl and append /events?after=1 for subsequent events. Replies
  accept a message. Per-account minute limits are 20 mutations and 180 reads.

## Reproduce Step 08

Use Node 24.24.0, pnpm 12.16.1 and local PostgreSQL 16. See
[Local start](#local-start) for initial setup. Install from the lockfile
with pnpm install --frozen-lockfile on a fresh checkout. For a seeded
local demo run pnpm demo:local in one terminal and pnpm worker in another.
The isolated Playwright test starts its own server and workers.

Commands used here included the initial dependency install and these checks.

```bash
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
pnpm add --save-exact @langchain/langgraph @langchain/langgraph-checkpoint-postgres @langchain/core
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm db:migrate
pnpm exec vitest run tests/integration/workflow.test.ts --reporter=verbose
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= OPENAI_API_KEY= pnpm build
git diff --check 081f060
git diff --cached --check
```

**PASS** Migration 006 applied in both databases and the repeat applied
zero. Lint, typecheck, 107 unit, 67 integration and five browser tests,
production build and whitespace checks passed. The three focused workflow
tests are included in the 67. tests/integration/{persistence,workflow}.test.ts
cover migration history, a restricted approval interrupt with zero grants,
invalid review rejection, same-thread approved resume, timed waits and
expired lease recovery.

**Manual verification** Inspected the HTTP event trace printed by
tests/e2e/access.spec.ts after the SQL Basics complaint. It showed
duplicate_report → identified → investigating → decided → executing →
verifying → agent_verification → notice_pending → agent_verification →
closed. In a disposable schema tests/e2e/crash-worker.ts killed the worker
after the grant commit. The restarted worker retained the operation ID.
Assertions found one original-term enrolment, one inbox receipt and the
protected SQL marker only after access was allowed. The test also checked
reply reopening, isolation, rate limits and idempotency.

**BLOCKED** None for local acceptance.

**NOT RUN** Live provider calls, real financial actions and deployment.
The school-A pilot used synthetic payments, simulated agents and a stored
fixture manager decision. Review has no new public endpoint or UI.

## Archived Step 07 handoff

**Step 07 complete · 2026-12-27.** Read [the build contract](TRINETRA.md)
and the next numbered prompt before continuing. No later step started.

## Run the three agents

Use the existing Node 24.24.0, pnpm 12.16.1 and local PostgreSQL 16 service.
The database was already running. See [Local start](#local-start) for initial
setup. The SDK was added once with `pnpm add --save-exact openai` and pinned
to 7.82.1 in package.json and pnpm-lock.yaml. On a fresh checkout install
from that lock with `pnpm install --frozen-lockfile`.

```bash
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm db:migrate
pnpm exec vitest run tests/integration/agents.test.ts --reporter=verbose
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= OPENAI_API_KEY= pnpm build
git diff --check f35b069
git diff --cached --check
```

The verbose test prints the three pairs below from a disposable test
schema. It signs in as a seeded learner, runs the actual bound adapters
and inspects the decision event before the controller invokes the existing
repair. It runs both worker tasks and verifies the delivered receipt in a
fresh read. No model service is needed. The existing Step 06 demo commands
still apply.

## Step 07 implementation

- `src/agents/{schemas,registry,provider,intake,investigator,verifier}.ts`
  implement separate advisory nodes. `src/agents/prompts/{intake,investigator,verifier}.v1.ts`
  contain the supplied system strings verbatim. There was no kit directory.
  The strict PLAN and ASSESS schemas accept enumerated tools with no
  arguments. The controller completes the mandatory set and runs a single
  bound batch. Citation aliases are local to that assessment, with required
  sources checked against deterministic facts. No agent has write tools.
- `src/server/agent-controller.ts` binds the learner, school, case and
  original report. Intake extracts only a small vocabulary and a language
  hint. Names, free-form logs, amounts, payment identifiers and contact
  details never enter provider requests. The pilot has one course alias C1.
  Unrecognised phrasing can require human review. A course or order
  ambiguity produces a single question.
- `src/server/{cases,investigate,verify,outbox}.ts` and `src/domain/policy.ts`
  use the existing financial checks, trusted decision, independent lesson
  probe, operation and receipt. The investigator cannot upgrade a decision.
  An unsupported automatic grant becomes AGENT_REVIEW. A stronger financial
  hold remains in place. The worker checks the verifier against fresh proof
  before delivery. Only the controller delivers and closes. A delivery-phase
  inspection can read an already closed case for a matching receipt.
- `src/server/staff.ts` and `src/app/ops/page.tsx` display the latest
  agent mode to staff. DECIDED and agent_verification events include prompt
  versions, phase, duration, attempts, mode, issue codes and validated
  summaries. They exclude raw requests, rejected answers and reasoning.
- `MODEL_MODE=fixture` is the default simulation. Optional openai mode
  uses the server's OPENAI_API_KEY and LLM_MODEL (default gpt-5-mini).
  The pinned SDK uses responses.parse with zodTextFormat, store disabled,
  a 20-second timeout, 1,000 output tokens and zero SDK retries. One local
  schema retry is allowed. Migration `db/migrations/005_agent_budget.sql`
  adds a durable counter. The controller reserves at most 12 requests per
  school and case including retries. Budget exhaustion, provider failure
  or unsupported claims produce a labelled simulation fallback and stop
  additional provider calls in the run. A degraded run cannot authorize
  a new unattended grant. Existing approval checks still apply.
- Tests are in `tests/unit/agents.test.ts`, `tests/integration/agents.test.ts`
  and the migration list in `tests/integration/persistence.test.ts`.

## Step 07 acceptance

| Status | Result |
| --- | --- |
| PASS | Migration 005 applied to both local databases. Development rerun applied zero. Lint, strict typecheck, 107 unit, 64 PostgreSQL and 5 Chromium tests, production build and whitespace checks passed. All 176 tests ran. |
| PASS | English, Hindi and Hinglish, fake approval, missing failure log, invalid tool, fabricated and insufficient citations, malformed JSON, timeout, exhausted budget, false verification and financial hold precedence. SDK parsing used an in-memory transport. |
| BLOCKED | None outstanding. |
| NOT RUN | Live model or payment provider calls, real customer contact, financial operations, deployment and later steps. Synthetic records, failure injection and mocked provider responses only. |

### Manual verification and redacted pairs

I inspected the verbose fixture output. E6 showed one correlated failure
and E4 showed confirmed absence in the investigation. In the later verifier
snapshot E4 instead referred to the delivered receipt. The test checked
zero model requests, zero grants at decision time, then one grant, one
operation and one delivered message after controller execution.

```json
{"role":"intake","mode":"simulation","input":{"ticketText":"paid locked","identityStatus":"verified","courseAliases":["C1"],"languageHint":"English","ambiguousOrder":false},"output":{"intent":"MISSING_ACCESS","courseAlias":"C1","missing":[],"next":"INVESTIGATE"}}
```

```json
{"role":"investigator","mode":"simulation","input":{"mode":"ASSESS","evidence":[{"ref":"E1","source":"order","value":{"owned":true,"single":true}},{"ref":"E2","source":"payments","value":{"captures":1,"captured":true,"status":"captured","fullMatch":true,"refund":false,"dispute":false,"accountMismatch":false}},{"ref":"E3","source":"risk","value":{"flagged":false,"cancelled":false}},{"ref":"E4","source":"enrolment","value":"absent"},{"ref":"E5","source":"lessonRules","value":{"published":true,"preview":false,"blocked":false,"prerequisite":false,"future":false}},{"ref":"E6","source":"jobHistory","value":{"total":1,"correlatedFailures":1}}]},"output":{"diagnosis":"JOB_FAILED","evidenceRefs":["E1","E2","E3","E4","E5","E6"],"unknowns":[],"suggestedNext":"POLICY"}}
```

```json
{"role":"verifier","mode":"simulation","input":{"mode":"ASSESS","delivery":true,"evidence":[{"ref":"E1","check":"currentPayment","passed":true},{"ref":"E2","check":"exactEnrolment","passed":true},{"ref":"E3","check":"paidLesson","passed":true},{"ref":"E4","check":"noticeReceipt","passed":true}],"repair":true,"retryAvailable":true,"explanation":null},"output":{"outcome":"VERIFIED","failedChecks":[],"evidenceRefs":["E1","E2","E3","E4"],"template":"RESTORED","handoff":null}}
```

The checkout included pending Step 06 work at f35b069. Git staging and
HEAD changed independently to bc56cb4 while checks ran. I issued no Git
write commands. The change since f35b069 includes previously pending files.

## Archived Step 06 handoff

**Step 06 complete · 2026-12-27.** Read [the build contract](TRINETRA.md)
and the next numbered prompt before continuing. No later step started.

## Reproduce the repair

Use Node 24 and pnpm 12.16.1. See [Local start](#local-start) for a fresh
checkout. The temporary Node directory from Step 05 had expired. This
host used the following commands with the existing local service and .env.

```bash
npm install --prefix /tmp/trinetra06 --no-audit --no-fund --ignore-scripts node-linux-x64@24
export PATH=/tmp/trinetra06/node_modules/.bin:$PATH NEXT_TELEMETRY_DISABLED=1
docker start trinetra-db-1
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm db:migrate
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= pnpm build
git diff --check ee95f42
git diff --cached --check
```

The repeatable demonstration is `pnpm test:e2e`. Chromium signs in as
learner-17, checks locked HTML and RSC, runs the server command, reads the
protected SQL marker, follows the delivered inbox link and replies to reopen.
Browser and integration tests use disposable schemas in the test database.
The persistent demo data is preserved. No public grant route was added.

## Step 06 implementation

- `db/migrations/004_repair.sql` links operations to their original grant,
  payment, proposal and case version. It records approval consumption,
  retry timing and a school pause. It limits pending tasks and dispatches.
- `src/server/repair.ts` exports the internal fixture command
  `repair({caseId, expectedVersion, proposalRef?})`. Use `fixtureControls`
  explicitly with `decideCase` to produce READY for the local pilot.
  Step 05's default controls still deny unavailable adapters. The pilot is
  bound to School A's SQL Basics and requires a current learner session.
  It fetches before locking, locks the case and original line in order and
  repeats fixture reads in the transaction. Local SHARE locks guard against
  concurrent inserts into evidence sources. This is a coarse local strategy.
  No atomicity is assumed for external providers.
- The operation key hashes school, mode, original line, learner, course,
  original term and GRANT. The transaction writes the original-term
  enrolment, operation, approval consumption if required, case events and
  verification task. An existing outside grant is re-investigated without
  counting it. A timeout reconciles on a new connection transaction, with
  one conditional retry and a final read or handoff.
- `src/server/verify.ts`, `lesson.ts` and `adapters/shared.ts` reuse the
  actual permission reader in a separate read-only repeatable snapshot.
  `src/server/outbox.ts` checks fresh evidence again under lock. A failed
  probe retries at 5 and 20 seconds from the first failure. Notice failures
  retry at 10 and 60 seconds. Billing risks stop delivery. There is no revoke.
- `src/server/inbox.ts` and `src/app/learn/page.tsx` expose delivered
  messages only to the original authenticated learner. The server builds
  the lesson link. A same-issue reply reopens and preserves the prior receipt.
  `src/domain/transitions.ts` and `src/server/cases.ts` support reinvestigation,
  reasoned handoff and closure within the delivery transaction.
- `src/worker/main.ts` polls only the two repair task kinds. Run
  `APP_ENV=test CLOCK_MODE=fixture MODEL_MODE=fixture PAYMENTS_MODE=fixture pnpm worker`
  alongside `pnpm demo` for the same fixture environment. The fixed clock
  stays still. Retry tests advance it explicitly. With system time the
  worker follows wall time. The worker never initiates a grant.
- Tests changed in `tests/integration/{repair,persistence}.test.ts` and
  `tests/e2e/access.spec.ts`. No repository dependency changes.

## Step 06 acceptance

| Status | Result |
| --- | --- |
| PASS | Migration 004 applied in both local databases. Rerun applied zero. Lint, typecheck, 91 unit, 54 integration, 5 Chromium, production build and whitespace checks passed. No skipped tests in the final suites. |
| PASS | Concurrent commands and lost acknowledgement return one reference. Simulated PostgreSQL timeouts roll back partial grants. One retry succeeds or hands off after the second failure. Approval consumption, pre-existing access, changed risk, denied lesson, notice retries, scoped inbox and reopening were checked. |
| PASS | The locked route returned HTTP 200 with no protected marker. The same learner saw the marker after repair. The second learner remained locked. |
| BLOCKED | None outstanding. |
| NOT RUN | External gateways or models, real customer contact, real financial operations, deployment and later steps. Failure injection, time advances, approvals and provider data were synthetic. |

Manual check on this host used the temporary harness
`node --conditions=react-server --import tsx /tmp/trinetra06/manual.cjs`.
In a fresh disposable schema, case-041 moved from NO_ENROLMENT to ALLOWED
and replay returned the same operation. A separately started worker picked up
the committed task, verified access, delivered one receipt and closed the
case. The original expiry remained 2027-06-30T18:30:00Z (1 July, midnight
IST). The worker stopped and the harness removed its own schema.

The checkout started at ee95f42. HEAD moved independently to f35b069 during
implementation. No staging, commit, push or deployment command was issued
by this assistant. Include untracked files when reviewing the full change.

## Archived Step 05 handoff

**Step 05 complete · 2026-12-25.** Read [the build contract](TRINETRA.md)
and the next numbered prompt before continuing. No later step has started.

## Run the policy checks

Use Node 24 and pnpm 12.16.1 with the existing local PostgreSQL 16 service.
See [Local start](#local-start) for a fresh checkout. The service was already
running. No dependency or lockfile changes were needed.

```bash
export T=/tmp/trinetra-YlWAmV3l
export PATH="$T/node_modules/.bin:$PATH" NEXT_TELEMETRY_DISABLED=1
pnpm db:migrate
pnpm db:migrate
APP_ENV=test pnpm db:migrate
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm exec vitest run tests/integration/cases.test.ts --reporter=verbose -t "prints the exact case-041"
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= pnpm build
git diff --check 421e195
git diff --cached --check
```

Run `pnpm test:e2e` directly with the Next dev lock free. On this host the
existing server was still healthy on port 3000. The following commands used
the existing temporary checkout and its installed dependencies for port
3100. Configuration was inherited in memory.

```bash
curl -sS --max-time 3 http://127.0.0.1:3000/api/health
cp -a src scripts tests db public package.json pnpm-lock.yaml playwright.config.ts next.config.ts tsconfig.json /tmp/trinetra-step02-09qBm48a/; for path in src tests db scripts public package.json pnpm-lock.yaml playwright.config.ts next.config.ts tsconfig.json pnpm-workspace.yaml postcss.config.mjs; do diff -qr "$path" "/tmp/trinetra-step02-09qBm48a/$path" || exit 1; done
node -e 'require("@next/env").loadEnvConfig(process.cwd(),true); process.chdir("/tmp/trinetra-step02-09qBm48a"); const r=require("node:child_process").spawnSync("pnpm", process.argv.slice(1), {stdio:"inherit"}); process.exitCode=r.status??1' test:e2e
```

## Step 05 implementation

- `src/domain/policy.ts` evaluates authenticated scope, original order,
  complete payment evidence, risk, entitlement, lesson, probe, capabilities,
  policy and review. It returns one reason, secondary flags, exact rule IDs,
  evidence references, policy version and any recheck deadline. Times are
  epoch milliseconds from the server clock. The default freshness limit
  is 60 seconds and capture grace is 120 seconds. Only trusted controller
  controls can change these values. No report text is used.
- `src/domain/evidence.ts`, `src/server/investigate.ts` and
  `src/server/adapters/risk.ts` share the capture and failed-job checks,
  allow fresh reads before a decision and check financial risks on
  uncaptured attempts. The Step 04 standalone investigation still writes
  only minimized evidence for an open case.
- `src/domain/transitions.ts` defines the 15 states, allowed transitions,
  optimistic versions, the single safe retry and verification and delivery
  guards. EXPLAINED is separate from CLOSED. HANDOFF keeps a human owner.
- `db/migrations/003_case_lifecycle.sql` adds first wait time, retry history,
  handoff team, typed event details and version uniqueness, course review
  requirements, proposal binding and a single pending policy recheck per case.
  The original migrations are unchanged.
- `src/server/cases.ts` exports controller-only
  `decideCase({schoolId, caseId, expectedVersion}, session, selection?, controls?)`
  and `advanceCase(scope, action)`. Resolve the session on the server. Only
  courseHint and choice are selection hints. The controller rechecks the
  session and case version, commits minimized evidence, transitions, events
  and tasks together and probes already enrolled learners. Payment waits
  use 30 and 120 seconds from the first wait. Grace waits use capture time.
  Calling decideCase again re-reads sources. No task consumer was added.
- An open linked incident pauses repairs. A reviewed grant requires a single
  same-school manager approval for the current case version, action, policy,
  unexpired deadline and fingerprint of fresh evidence plus course restriction.
  Policy v3 still requires a confirmed failure. Unknown causes stay in review
  under v3 even with approval. The adapter defaults to unavailable until a
  real idempotent command exists. Only tests inject that capability.
- The lifecycle reader requires scoped operation absence evidence for a retry.
  Closure requires the successful operation, matching non-preview Lesson 1
  probe for this learner and version, verification event and delivered repair
  inbox receipt. Step 05 provides no command, approval or delivery service.
- `tests/unit/{policy,transitions}.test.ts` and
  `tests/integration/cases.test.ts` cover the rules and persistence.
  `tests/integration/learner-fixture.ts` shares the existing disposable schema
  and session setup with `tests/integration/investigate.test.ts`.
  `tests/integration/persistence.test.ts` expects migration 003.

## Step 05 acceptance

| Status | Result |
| --- | --- |
| PASS | Migration 003 applied once in each local DB. The second dev run applied zero. Random test schemas isolated all scenario data. |
| PASS | Lint, strict typecheck, production build with blank DB and session settings, 91 unit tests, 39 PostgreSQL integration tests and 5 Chromium tests. All 135 full-suite tests ran. The separate filtered trace rerun selected one and skipped 15 by design. |
| PASS | Identity mismatch, stale risk, refunds despite approval, missing hard conditions, untrusted claims, timing boundaries, fresh approval checks, active access, pause, optimistic conflict, atomic event failure rollback, safe retry limit and receipt-gated closure. |
| BLOCKED in original checkout only | The running Next server held the dev lock. Browser regression tests passed on the diff-verified temporary copy. No outstanding Step 05 acceptance blocker. |
| NOT RUN | Actual access repairs, automated task consumption, real approval or inbox delivery, external models or gateways, financial operations, customer contact, deployment and later steps. Capability, operation, approval, absence, verification and receipt records in lifecycle scenarios were synthetic. |

### Manual verification of case-041

I checked the printed rule sequence from the persisted decision event.
The fixture produced policy v3 ALLOW with JOB_FAILED and reached READY
at version 4 through OPEN, IDENTIFIED and INVESTIGATING. The competing
decision lost the version check. Exactly one evidence row remained and
there was no grant, operation, approval, message or scheduled task.

```text
IDENTITY_VERIFIED → OWNED_LINE → FRESH_EVIDENCE → FINANCIAL_CLEAR → FULL_CAPTURE → ORIGINAL_TERM → PROTECTED_DUE → ABSENCE_CONFIRMED → IDEMPOTENT_ADAPTER → VERIFIER_AVAILABLE → WRITES_ENABLED → GRANT_AVAILABLE → GRACE_ELAPSED → JOB_FAILED
```

Git state changed independently during implementation. The initial checkout
was clean at `421e195`. Compare against that revision to see the complete
step. I issued no staging, commit, push or deployment commands.

## Archived Step 04 handoff

## Run the evidence investigation

Use Node 24 and pnpm 12.16.1. See [Local start](#local-start) for fresh
checkout setup and [Run the learner demo](#run-the-learner-demo) for the
existing UI. Step 04 adds a server integration function and a direct
PostgreSQL test. There is no new UI, agent or HTTP endpoint.

```bash
# On this host, use the temporary Node 24 and standalone Compose from Step 01
export T=/tmp/trinetra-YlWAmV3l
export PATH="$T/node_modules/.bin:$PATH" NEXT_TELEMETRY_DISABLED=1
"$T/docker-compose-linux-x86_64" up -d --wait db
pnpm db:setup
pnpm exec vitest run tests/integration/investigate.test.ts --reporter=verbose
```

The test creates a random schema in the verified test DB for each scenario,
runs existing migrations and fixtures, and signs in using the local session
service. It associates evidence with the single open case-041 in School A.
The test reads back the stored snapshot, prints a redacted example, and
removes only its disposable schema. The persistent demo is unchanged.
PostgreSQL was already running for the Step 04 checks.

## Step 04 implementation

- `src/domain/evidence.ts` defines strict Zod contracts for known and
  unknown facts, normalized payments, selection, classification and the
  minimized snapshot. Unknown data never supplies a successful value.
- `src/server/adapters/school.ts` verifies the active session, learner,
  school and order ownership, issues immutable line references and reads
  enrolment and lesson rules. A confirmed absence is a known value.
  `risk.ts` reads current flags and cancellation. `jobs.ts` correlates
  school, order, line, course, webhook, job and event chronology.
- `src/server/adapters/payments.ts` uses the seeded fixture gateway. Full
  reads require a reference issued from the bound order's attempt list.
  The pilot accepts complete lists of up to ten attempts. Overflow is
  incomplete evidence. Failed attempts remain separate. Razorpay Test Mode
  is a future provider implementation and currently yields unknown evidence.
- `src/server/adapters/shared.ts` bounds each SQL statement to 750 ms
  and each source lookup to 1.8 seconds. References outside the short
  synthetic label format are hashed before display.
- `src/server/investigate.ts` exports
  `investigate(session, { caseId, courseHint?, choice? })`. Pass the
  server-resolved session from `resolveSession`. The course hint can only
  filter owned records. Ambiguity returns scoped selection keys, which are
  checked again against the owned list. Multi-line and out-of-pilot
  courses are unsupported. No price-only lookup is available.
- Payment attempts, risk, enrolment, lesson rules and jobs are read in
  parallel. Possible captures receive a detail read. Missing, future-dated
  or over-30-second-old risk observations cannot establish clear risk.
  The classification is a diagnosis only. A successful webhook
  acknowledgement alone is insufficient for `JOB_FAILED`.
- The sole investigation write is a scoped insert into `evidence` after
  rechecking the open case, session and line ownership. `source_revision`
  stores a SHA-256 fingerprint over the selected line, consequential
  facts and outcome. `observed_at` and the random evidence ID stay outside
  that fingerprint. No case state, ownership, policy, approval, operation,
  access, payment, task or notification changes are made.
- `tests/unit/evidence.test.ts` and `tests/integration/investigate.test.ts`
  add the checks below. No migrations, dependencies or previous application
  files needed changes for Step 04.

## Step 04 acceptance

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm exec vitest run tests/integration/investigate.test.ts --reporter=verbose -t "canonical open case"
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= pnpm build
git diff --check
git diff --cached --check
```

| Status | Result |
| --- | --- |
| PASS | Lint, strict typecheck, production build, 29 unit, 23 PostgreSQL integration and 5 Chromium tests. The full suites had no skips. The additional filtered command ran one snapshot test only. |
| PASS | Canonical failed job, missing job despite HTTP 200, delayed events, same-price isolation, wrong tenant, revoked session, ambiguous selection, multi-line exclusion and unbound payment references. |
| PASS | Two captures, failed attempts, incomplete pagination, authorised-only, inconsistent capture, merchant/mode/order mismatch, wrong currency or amount, partial refund, absent refund field and conflicting details. |
| PASS | A PostgreSQL lock forced a real risk timeout. Stale risk, fresh flags, future lesson release, active enrolment and independent denial were also checked. |
| PASS | Canonical before/after checksums matched across all non-evidence tenant tables in both schools. School B received no evidence. A one-minute reread changed the observation time without changing the revision. A new job or changed financial value changed it. |
| BLOCKED in original checkout only | The existing Next dev process held the checkout lock. Playwright ran on a temporary copy verified by diff against the source, tests, manifest, lockfile, configs and migrations. The existing server was left intact. No Step 04 acceptance check remains blocked. |
| NOT RUN | Razorpay or model calls, customer contact, real financial operations, policy authorization, remediation, deployment and later steps. The gateway and school records were synthetic. Malformed, conflicting, delayed and stale observations were simulated in isolated tests. |

### Manual verification and redacted snapshot

The canonical test read back the stored row for case-041. The capture was
INR 249900 paise. Lesson 1 was published, non-preview and due, with no
enrolment. The HTTP 200 acknowledgement and worker failure were two
different facts. The following excerpt omits technical IDs and payloads.

```json
{
  "reason": "JOB_FAILED",
  "line": "line-88",
  "captures": 1,
  "failedAttempts": [],
  "enrolment": "absent",
  "risk": { "flagged": false, "cancelled": false },
  "jobs": { "total": 1, "correlatedFailures": 1, "acknowledgement": 200 },
  "capture": {
    "status": "captured", "captured": true, "amount": 249900, "currency": "INR",
    "amountRefunded": 0, "refundPending": false, "disputed": false
  }
}
```

| Source | Known record reference |
| --- | --- |
| orders | line-88 |
| payments | order-88 |
| payment | pay-88 |
| risk | order-88 |
| enrolment | line-88 |
| lesson | lesson-1 |
| jobs | job-88 |

Observed revision
`72e37414f97358922a01253425ebec7b8c2e15f84c05cee229fa2d136945a2c8`.

Initial HEAD was `da7e9fe` with pending Step 03 work. During this session
local `main` and `origin/main` advanced through `95f10d8` and `59689ab`
outside the assistant's commands. No Git writes were issued by the
assistant. Preserve the current checkout and recheck its status.

---

## Archived Step 03 handoff

## Run the learner demo

Use Node 24 and pnpm 12.16.1 in the repository root. For first-time setup,
see [Local start](#local-start). Keep the ignored local settings. With the
existing test database, the following launcher migrates and seeds without
resetting evidence. Use one Next dev process per checkout.

```bash
docker compose up -d --wait db
pnpm db:setup
pnpm demo
```

On this machine, the temporary Step 01 tools still worked. If needed,
use these Bash commands instead of the system Node and Compose commands.

```bash
export T=/tmp/trinetra-YlWAmV3l
export PATH="$T/node_modules/.bin:$PATH" NEXT_TELEMETRY_DISABLED=1
"$T/docker-compose-linux-x86_64" up -d --wait db
pnpm db:setup
pnpm demo
```

1. Open http://127.0.0.1:3000/demo using the exact configured origin.
   Select **learner-17** and check Lesson 1 in SQL Basics. The canonical
   fixture has no enrolment. The support link passes an untrusted hint
   only. The support page ignores it and remains a placeholder.
2. Open the same URL in a separate private browser context and select
   **learner-18**. The two sessions stay independent. Both learners are
   locked in the preserved seed. Only the disposable browser tests create
   an allowed fixture. There is no grant control.
3. Sign out in one window and refresh the other. Staff sign-ins go to
   `/ops`. Operators can read School A cases. Managers can additionally
   read proposals. There are no approval or repair actions.

## Step 03 implementation

- `.env.example`, `package.json`, `src/server/config.ts`, `local.ts` and
  `src/proxy.ts` gate the demo. `ENABLE_DEMO_SIGN_IN` defaults to false,
  separate from fault controls. `pnpm demo` explicitly opts in on the local
  development server with the fixed test clock. An ordinary local dev run
  requires the flag and a seeded dev DB. Only loopback is supported.
  Hosted/production builds cannot enable the picker. The origin must match
  the browser, including port. Do not publish or forward the demo.
- `src/app/demo`, `src/app/auth`, `src/server/auth-request.ts`,
  `sessions.ts` and `queries.ts` use a fixed School A account list,
  exact-origin POSTs and signed CSRF values bound to an HttpOnly login
  challenge or the current session. A login replaces the previous session.
  Only a keyed hash of each random 32-byte token is stored. The cookie
  uses HttpOnly, SameSite Strict and Secure on HTTPS. PostgreSQL wall time
  enforces the one-hour expiry. Sign-out revokes the session and clears
  the cookie. The account, role and school are read from the database.
- `src/server/permissions.ts` and `lesson.ts` implement the permission
  decision and internal, read-only `probeLesson`. It rechecks a bound
  learner session and fetches fresh committed data for the exact protected
  lesson. The probe returns the actual resource ID, reason and check time.
  Invalid targets yield no resource. Session expiry, role mismatch, preview,
  hidden content, explicit blocks and ambiguous terms cannot prove access.
  The single-course fixture uses cohort C. With no prerequisite completion
  source, a required prerequisite fails closed.
- `src/app/learn`, `src/app/ops`, `src/server/staff.ts`, the home page,
  layout and global styles provide the learner and read-only staff views.
  Only an allowed server render includes the original SQL example. There
  is no public probe, impersonation route or separate content endpoint.
- `tests/unit/permissions.test.ts`, `tests/e2e/access.spec.ts`,
  `tests/e2e/run.ts` and `playwright.config.ts` exercise the boundary.
  Use `pnpm test:e2e` so the app and test process share a fresh, disposable
  test schema. The runner removes only its generated schema. Neither the
  migrations nor the dependency lockfile changed.

## Step 03 checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= pnpm build
git diff --check
git diff --cached --check
```

| Status | Result |
| --- | --- |
| PASS | Lint, strict typecheck, 26 unit tests, 12 real PostgreSQL tests, 5 Chromium tests and production build. No skips. |
| PASS | Session rotation and revocation, hashed storage, invalid origins and CSRF, arbitrary account fields, learner/staff isolation, manager-only proposals and school scoping. |
| PASS | Direct HTML and React Server Component responses contained the lesson marker only when allowed. The independent read agreed for both learners, staff, wrong tenant, hidden lesson, active enrolment and explicit denial. Anonymous and signed-out direct reads returned 404. Dynamic lesson responses had no-store and the built static assets contained no lesson marker. |
| PASS | Production-mode picker GET returned 404 and login POST returned 403 with the sign-in flag on. Liveness and readiness returned 200. |
| BLOCKED in original checkout | The existing Next dev process on port 3000 held the checkout lock. Browser checks ran on an isolated copy with matching sources, tests, migration files, package manifest and lockfile. The original server and PostgreSQL remained running. |
| NOT RUN | HTTPS transport, deployment to a hosted platform, third-party providers, customer actions, financial operations and later workflows. All identities and access fixtures were synthetic. |

**Manual verification** used `PORT=3001 APP_ORIGIN=http://127.0.0.1:3001 pnpm demo`.
The picker, locked SQL Basics card and lesson were checked in Chromium at
1100 and 390 px. Sign-out returned to the home page. A screenshot taken
during hydration temporarily changed an input's caret style. Repeating
after hydration without that change produced no browser warnings or errors.
The persistent seed still had zero enrolments and no new migrations.

To reproduce the separate production gate check after building, run the
server and then use another terminal for curl.

```bash
APP_ORIGIN=http://127.0.0.1:3102 ENABLE_DEMO_SIGN_IN=true pnpm start --port 3102
# Separate terminal
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3102/demo
curl -sS -o /dev/null -w '%{http_code}\n' -H 'Origin: http://127.0.0.1:3102' -d 'slot=one' http://127.0.0.1:3102/auth/sign-in
curl -fsS http://127.0.0.1:3102/api/health
curl -fsS http://127.0.0.1:3102/api/ready
```

The temporary servers were stopped. The starting HEAD was `3ebcba5`
with an existing modified Step 02 handoff. During the work, local
`main` and `origin/main` advanced to `da7e9fe` outside the assistant's
commands. No Git writes were issued by the assistant. Check the tree
before continuing.

---

## Archived Step 02 handoff

The following sections describe the Step 02 baseline.

## Step 02 local start

Use Node 24, pnpm 12.16.1 and PostgreSQL 16. For initial installation,
secret generation, the standalone Compose fallback or local PostgreSQL
URLs, see [Local start](#local-start). No dependency or lockfile changes.

```bash
docker compose up -d --wait db
pnpm db:setup
pnpm db:migrate
pnpm db:seed
```

The default target is the development DB. To reproduce the January case,
use **Terminal 1** for the following command instead of a normal dev
server. It migrates and seeds the test DB, forces both providers to
fixture mode, sets the fixed clock and starts Next.js on loopback.

```bash
pnpm demo
```

**Terminal 2** can run the idle worker with the same settings.

```bash
APP_ENV=test CLOCK_MODE=fixture PAYMENTS_MODE=fixture MODEL_MODE=fixture pnpm worker
```

The demo displays 15 Jan 2027, 12:00 IST (06:30 UTC). The default
`pnpm dev` and `pnpm worker` still use system time. The fixed clock is
restricted to test mode with both providers set to fixture. No incoming
request can configure it. Session expiry always uses PostgreSQL wall time.
The three workspace previews remain unavailable. There is no resolution
controller, real payment processing, model call or automatic repair.

## Step 02 files and invariants

- `db/migrations/001_domain.sql` and `002_workflow.sql` define the school,
  accounts, sessions, learning, purchase, policy, access and workflow data.
  IDs are internal UUIDs. Public refs can repeat in another school.
  Amounts are integer paise and instants are `timestamptz`.
- `src/server/migrations.ts`, `scripts/database.ts` and `package.json`
  add the migration, seed and demo commands. Each migration rechecks
  `schema_migrations` under a transaction advisory lock. The SQL and
  history row commit together. Append numbered files from 003 onwards.
  Never modify applied files. A checksum or filename mismatch stops the run.
- `src/server/fixtures.ts` creates both schools atomically with deterministic
  UUIDs. Existing fixture schools are skipped in full. Rerunning seed
  preserves prior evidence and any later state. It does not reset a demo.
- `src/server/queries.ts` reads scoped purchase candidates, jobs, policy,
  lesson facts, sessions, events and counts. It records bounded evidence
  and sets approval deadlines and task times using the injected clock.
  `src/server/clock.ts`, `config.ts` and `src/app/layout.tsx` implement
  the clock guard and Asia/Kolkata display.
- An open case has no entitlement key until a trusted match links its
  learner to the original line. One open matched case per school and line
  is enforced, with duplicate reports stored separately in `case_triggers`.
  Case events use a serialized per-case counter. The original line binds
  the grant to its school, learner, course, cohort and exact half-open term.
  A permission override records a separate denial even with an active grant.
- `tests/unit/clock.test.ts`, `tests/integration/persistence.test.ts`,
  `tests/e2e/workspaces.spec.ts` and `playwright.config.ts` cover the new
  behavior. Each persistence test creates its own random schema in the
  verified test DB, sets a transaction-local search path and removes only
  that schema. No database or persistent demo tables are dropped.

## Step 02 acceptance

The following checks used Node 24.24.0, PostgreSQL 16.16, pg 8.23.1,
Vitest 4.1.12 and Playwright 1.66.1. The Step 01 standalone Compose
binary was still available and the existing PostgreSQL service was running.

```bash
export T=/tmp/trinetra-YlWAmV3l
export PATH="$T/node_modules/.bin:$PATH" NEXT_TELEMETRY_DISABLED=1
"$T/docker-compose-linux-x86_64" up -d --wait db
pnpm db:setup
pnpm db:migrate
pnpm db:migrate
pnpm db:seed
pnpm db:seed
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= pnpm build
pnpm test:e2e
git diff --check
git diff --cached --check
```

**PASS** — 2 migrations then 0, 2 schools inserted then 0. Both dev seed
runs reported identical counts. The duplicate column counts repeated line,
provider payment, provider event and enrolment keys.

| School | Accounts | Orders | Lines | Payments | Webhooks | Jobs | Cases | Triggers | Events | Enrolments | Duplicates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 4 | 2 | 2 | 2 | 1 | 1 | 1 | 1 | 1 | 0 | 0 |
| B | 3 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 0 |

**Manual SQL verification** — School A's learner-17 has order-88,
line-88 and pay-88 for SQL Basics, cohort C. The synthetic captured payment
of 249900 paise links to an HTTP 200 webhook acknowledgement and failed
job-88. The original term runs from noon IST on 14 Jan 2027 up to, but
excluding, midnight IST on 1 Jul 2027. Learner-18's same-price order-89
has no correlated failure. Neither learner has an enrolment. The seeded
case-041 is open, assigned to the operator and unverified. School B
deliberately reuses labels to challenge scope checks.

**PASS** — lint, strict typecheck, production build with blank runtime
settings, 23 unit tests and 12 PostgreSQL integration tests. Tests include
migration rollback, drift detection, concurrent migration runners, repeated
seeding with prior evidence, cross-school FK failure (23503), rollback of
a preceding task, key uniqueness, wall-clock session expiry, and two
concurrent grant attempts producing one insert and one conflict (23505).

**PASS** — 2 Chromium tests for the existing navigation and request-proof
fixture time. No skipped tests. With the demo running, both curl requests
returned 200. A browser request to `/?clock=1999-01-01` still displayed
15 Jan 2027, 12:00 IST, fixture payments and fixture model.

```bash
PORT=3001 APP_ORIGIN=http://127.0.0.1:3001 pnpm demo
# In a separate terminal
curl -fsS -w ' %{http_code}\n' http://127.0.0.1:3001/api/health
curl -fsS -w ' %{http_code}\n' http://127.0.0.1:3001/api/ready
```

**BLOCKED in the original checkout only** — A pre-existing Next dev
process on 3000 held the dev lock. The first `pnpm demo` migrated and
seeded the test DB before Next refused a second server. To preserve the
running app, the demo and Playwright ran in a temporary copy with matching
sources, tests, migrations, manifest and lockfile verified by diff. The
copy inherited environment settings without copying the private env file.
Stop the demo before running Playwright in the same checkout. The temporary
servers were stopped. The existing server, PostgreSQL and persisted demo
data were left intact. There is no unresolved Step 02 acceptance blocker.

**NOT RUN** — External integrations, real customers or transactions,
later workflow behavior and deployment. Payment, webhook, job failure
and clock data are synthetic. PostgreSQL and the concurrency checks are real.

The starting tree was clean at `df06804`. During Step 02, the local
`main` and `origin/main` references advanced through `7d76cfc`,
`5f3abf8` and `3ebcba5` outside the assistant's commands. No Git writes
were issued by the assistant. Recheck the current tree before continuing.

---

## Archived Step 01 handoff

The following sections record the Step 01 baseline. Use the Step 02
instructions above for the new demo, clock and database commands.

## Local start

Use the repository root, Node 24 (see `.nvmrc`) and pnpm 12.16.1.
On a fresh checkout, install and create a private local `.env` once.
The Node command generates separate 32-byte session and database secrets
without printing them. It refuses to overwrite an existing file. This
checkout already has both secrets in its ignored `.env`. Keep that file
paired with the PostgreSQL volume across restarts.

```bash
pnpm install --frozen-lockfile
node --input-type=module <<'JS'
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const template = readFileSync('.env.example','utf8');
writeFileSync('.env', template.replace(/^(SESSION_SECRET|POSTGRES_PASSWORD)=$/gm,
  key => key + randomBytes(32).toString('hex')), { flag: 'wx', mode: 0o600 });
JS
```

**Terminal 1** starts PostgreSQL and the app at http://127.0.0.1:3000.

```bash
docker compose up -d --wait db
pnpm db:setup
pnpm dev
```

**Terminal 2** runs the idle worker. Stop each foreground process with
Ctrl+C. Use `docker compose stop db` to stop the database and retain its data.

```bash
pnpm worker
```

**This host** has Node 26 and no Compose plugin. For these checks, Node
24.24.0 and the checksum-verified standalone Docker Compose v5.8.1 were
installed under a temporary directory. While it exists, run the following
in both Bash terminals first and replace `docker compose` with
`"$T/docker-compose-linux-x86_64"`. For a permanent setup, select Node 24
in your version manager and install the Docker Compose plugin.

```bash
export T=/tmp/trinetra-YlWAmV3l
export PATH="$T/node_modules/.bin:$PATH" NEXT_TELEMETRY_DISABLED=1
```

**Without Docker**, point `DATABASE_URL` and `TEST_DATABASE_URL` in `.env`
at a local PostgreSQL 16 instance. Skip the Compose commands. Use plain
`postgresql://` URLs with a loopback host, no query parameters, and distinct
simple database names for synthetic data. The dev database must exist.
The test role needs access to the dev database (or `postgres` on a separate
server) and CREATEDB if the test database is absent. Alternatively supply
both databases pre-created. Setup never drops or replaces a database.

## Implementation

- One root App Router project. `package.json`, `pnpm-lock.yaml`,
  `pnpm-workspace.yaml` (esbuild install only), `.nvmrc`, TypeScript,
  Next, ESLint, PostCSS, Vitest and Playwright configs define the toolchain.
  Next dev generated `AGENTS.md`. The existing ignore rules now also exclude
  Playwright output.
- `src/app` and `public/layers.svg` provide the home page, Learn, Support
  and Operations previews. Unavailable features are labelled. Only boolean
  configuration flags feed the mode display. The two Node GET routes are
  `/api/health` and `/api/ready`. Neither returns connection details.
- `.env.example`, `compose.yaml`, `scripts/setup-db.ts` and `src/server`
  provide validated local settings and a lazy five-connection pool per
  process. PostgreSQL listens on 127.0.0.1:5433 with a named volume.
  `APP_ENV=local` uses `trinetra_dev`. `APP_ENV=test` selects
  `trinetra_test`. Production environments, live modes and equal database
  names are rejected. Restart processes after changing settings.
- `src/worker/main.ts` explicitly loads env with `@next/env`, checks the
  database, backs off from 1 to 30 seconds when idle and closes the pool on
  shutdown. No queue or business operations run.
- Payments and model modes default to `fixture`. The optional modes
  `razorpay_test` and `openai` validate their respective keys only.
  No provider adapters, credentials or calls are needed. The clock is
  system-only and demo controls default to off.
- `tests/unit`, `tests/integration` and `tests/e2e` cover configuration,
  database behavior and workspace navigation respectively.

### Verified versions

`pnpm list --depth 0` reported Next.js, @next/env and eslint-config-next
16.5.3, React and React DOM 19.3.1, server-only 0.0.1, pg 8.23.1, Zod 4.6.7,
Tailwind and @tailwindcss/postcss 4.3.5, TypeScript 6.0.3, ESLint 9.39.5,
tsx 4.23.16, Vitest 4.1.12 and Playwright 1.66.1. ESLint 9 matches the
React, import and JSX accessibility plugins' peer ranges. Docker Engine
29.9.2 ran PostgreSQL 16.16 from `postgres:16`.

## Acceptance

| Status | Observations |
| --- | --- |
| PASS | Frozen install under Node 24, lint, strict typecheck and production build with blank DB URLs and session secret. Turbopack needed local port access for PostCSS and a fresh build cache after a sandbox denial. |
| PASS | Compose health check, setup twice (created, then already present), both databases confirmed. Worker reported ready heartbeats and stopped cleanly on Ctrl+C. |
| PASS | 20 unit tests, 2 real PostgreSQL integration tests including rollback and connection reuse, 1 Chromium navigation test. No skips. |
| PASS | Dev and production curl checks returned 200 for both routes. With an isolated unreachable test URL, health returned 200 and ready returned 503 in 66 ms. |
| PASS | Manual visual inspection at 390, 768 and 1280 px. The tablet artwork no longer overlaps the text. The fixture labels and unavailable previews are visible. |
| BLOCKED | System `docker compose version` is unavailable. The standalone binary ran the requested service successfully. No Step 01 acceptance check remains blocked. |
| NOT RUN | Separate non-Docker installation, external providers, real customer or financial operations, later steps and deployment. The only simulated outage used a process-local URL override. |

The app, worker and Compose database were stopped after checks. The
volume and ignored local settings remain. Starting HEAD was `29b5661`.
During verification, `main` and the local `origin/main` reference advanced
to `ba52e93` outside this work session. That commit contains the initial
scaffold. No Git write commands were run by the assistant. Check the working
tree before continuing.

### Reproduce the checks

Start the database first. Stop the dev server before Playwright, which
starts its own fixture server on 3100. Install Chromium once if absent.

```bash
pnpm list --depth 0
pnpm db:setup
pnpm db:setup
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm exec playwright install --only-shell --no-remove chromium
pnpm test:e2e
SESSION_SECRET= DATABASE_URL= TEST_DATABASE_URL= pnpm build
git diff --check
git diff --cached --check
```

With `pnpm dev` running, check liveness and readiness from another shell.

```bash
curl -fsS -w ' %{http_code}\n' http://127.0.0.1:3000/api/health
curl -fsS -w ' %{http_code}\n' http://127.0.0.1:3000/api/ready
```

After building, stop dev and run these two production servers in separate
shells. The unreachable URL applies only to the second process.

```bash
pnpm start
APP_ENV=test TEST_DATABASE_URL=postgresql://127.0.0.1:1/unreachable pnpm start --port 3101
```

```bash
for port in 3000 3101; do
  for route in health ready; do
    curl -sS -w " $port/$route %{http_code} %{time_total}s\n" "http://127.0.0.1:$port/api/$route"
  done
done
```

---

## Archived Step 00 handoff

The remaining sections describe the pre-scaffold checkout and its historical checks.

## Repository map

- Work at `/home/ayush/Project/Trinetra`, the Git root. Initial HEAD was
  `93d0ead` on `main` tracking `origin/main`. The starting tree was clean.
- The only tracked file was `.gitignore`, with Next.js and Node ignore patterns.
  It is unchanged. No applicable `AGENTS.md` was found.
- `docs/TRINETRA.md` defines the product, authority, safety rules and planned
  source layout. `docs/BUILD-STATE.md` is this handoff.
- No package manifest, lockfile, installed project dependencies, scripts,
  pages, API routes, worker, migrations, tests or design conventions exist.
  Create the single app at the root in a later step. All source paths in the
  contract are planned.
- No `trinetra-kit` was found in the repository or at `../trinetra-kit`.
  Use the numbered prompts' inline specifications. If supplied later,
  keep `trinetra-kit/tests/cases.json` and `trinetra-kit/agents` immutable.

## Local tools and decisions

| Check | Observed | Decision |
| --- | --- | --- |
| `node --version` | v26.13.0 | Select Node 24 LTS before setup. No local Node 24 was identified in the checked locations. |
| `pnpm --version` | 12.16.1 | Use pnpm and one root `pnpm-lock.yaml`. Confirm compatibility under Node 24 before pinning. |
| `npm --version` | 12.2.1 | Available. Keep pnpm as the only project package manager. |
| PostgreSQL commands | No `psql`, `pg_isready`, `pg_ctl`, `postgres`, `initdb`, `pg_config` or `pg_lsclusters` on PATH | Provide PostgreSQL 16 for database work. No server connection attempted. |
| `docker --version` | 29.9.2 | Possible local PostgreSQL host. Daemon and images unchecked. |
| `docker compose version` | BLOCKED, unknown command | No standalone `docker-compose` or `podman-compose` on PATH either. |
| `podman --version` | BLOCKED, read-only runtime directory | `pacman -Q podman` reports 6.1.4-1.1. Runtime unverified. |
| `sqlite3 --version` | 3.54.0 | Available. The project requires PostgreSQL 16. |

Use the full stack in [the contract](TRINETRA.md#implementation-baseline).
No application package versions have been selected or verified. Check installed
versions and API signatures before use. The model and test gateway are separate
opt-ins. Keep both disabled for the offline demo.

## Step 00 complete

Inspected the baseline and wrote the contract and handoff only. No Step 00
blocker. The runtime mismatch and missing database tooling affect later setup.
No credentials, provider calls, installs, app generation, commits or deployments
were needed.

| Status | Checks and results |
| --- | --- |
| PASS | Repository inventory, initial Git status, tool discovery and contract review. |
| PASS | Read both files back, checked Markdown file hygiene and links, and verified the Git change scope. |
| BLOCKED | Optional Compose and Podman CLI checks as detailed above. |
| NOT RUN | App build, lint, typecheck, Vitest, Playwright, database and offline demo checks. No project scripts or app exist. No outcomes were simulated. |

## Next step and remaining work

**Step 01** is the next numbered prompt. Its exact scope was not supplied.
Assume root project setup is next, subject to that prompt. Recheck status and
instructions, select Node 24, confirm pnpm and preserve the existing ignore
rules. Arrange PostgreSQL 16 when needed. No live keys are required.

No project commands were found. Proposed commands for later steps, once the
manifest and corresponding scripts exist, are `pnpm install`, `pnpm dev`,
`pnpm worker`, `pnpm db:migrate`, `pnpm lint`, `pnpm typecheck`, `pnpm test`,
`pnpm test:e2e` and `pnpm build`. Use `pnpm list --depth 0` after installation
to inspect resolved dependencies. None of these ran in Step 00.

All implementation and runtime verification remain. Preserve test-only school
isolation, exact ownership checks and the ban on money movement and access
transfer, extension or revocation. Only the controller may advance a case.
Repair once, verify the protected lesson independently and obtain the secure
inbox receipt before closing. Uncertainty requires an open human-owned case.
Three related failures require group review.

## Step 00 verification commands

The following baseline commands inspected the checkout and tools. The Git
ignore probe returned 1 because neither document is ignored.

```bash
pwd -P
ls -la
git status --short --branch --untracked-files=normal
git rev-parse --show-toplevel
git ls-files
git log -1 --format='%h %s'
cat .gitignore
rg --files --hidden --no-ignore -g '!.git' -g '!.aws' -g '!.agents' -g '!.codex' -g '!node_modules' -g '!.env*'
find . -name .git -prune -o -name .aws -prune -o -name AGENTS.md -print -o -name trinetra-kit -print
git check-ignore -v --non-matching docs/TRINETRA.md docs/BUILD-STATE.md
node --version
npm --version
pnpm --version
docker --version
docker compose version
podman --version
pacman -Q podman
sqlite3 --version
for tool in docker-compose podman-compose psql pg_isready pg_ctl postgres initdb pg_config pg_lsclusters; do command -v "$tool" || printf '%s absent from PATH\n' "$tool"; done
```

The acceptance checks below passed. The status assertion applies only to the
original Step 00 checkout with these two new files still untracked. Manual
review followed the handoff link to the contract and confirmed that a missing
inbox receipt leaves the case open with a human even if Lesson 1 opens.

```bash
set -e
cat docs/TRINETRA.md docs/BUILD-STATE.md
git diff --check
git diff --cached --check
git status --short --branch --untracked-files=all
test "$(git status --porcelain=v1 --untracked-files=all)" = "$(printf '?? docs/BUILD-STATE.md\n?? docs/TRINETRA.md')"
python3 - <<'PY'
from pathlib import Path
import re
for path in map(Path, ['docs/TRINETRA.md', 'docs/BUILD-STATE.md']):
    body = path.read_text(encoding='utf-8')
    assert body.endswith('\n') and all(line == line.rstrip() for line in body.splitlines())
    assert not re.search(r'^(<<<<<<<|=======|>>>>>>>)', body, re.M)
    links = re.findall(r'\]\(([^)]+)\)', body)
    for link in links:
        filename, _, anchor = link.partition('#')
        target = (path.parent / filename).read_text(encoding='utf-8')
        if anchor:
            assert anchor in [h.lower().replace(' ', '-') for h in re.findall(r'^#+ (.+)$', target, re.M)]
    print(f'PASS {path}: whitespace, conflict markers, {len(links)} links')
PY
```
