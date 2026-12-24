# TRINETRA build contract

Team Avid · Step 00 · Formerly ResolveAI

This file is the source of truth for later numbered steps. Read it and
[BUILD-STATE.md](BUILD-STATE.md) before changing the project. Use the next
numbered prompt for implementation details. Preserve the boundaries below.

## Resolution to demonstrate

An authenticated learner reports “I paid ₹2,499 for SQL Basics yesterday, but Lesson 1 is locked.”

1. Bind the request to the authenticated learner and school. Confirm the exact
   learner, order, successful payment and course against trusted records in
   that school. The report supplies clues only. Never infer ownership from
   price, text, email alone or a screenshot.
2. Diagnose the lock and let deterministic rules decide whether a repair is
   authorized. The only permitted repair restores the confirmed learner's
   missing access to the purchased course. If access already works, skip the write.
3. Apply an authorized repair once through a scoped command. Retries and
   duplicate reports must not repeat the effect.
4. Independently check that the same learner can actually open the protected,
   non-preview Lesson 1. A successful write or an enrollment flag is insufficient.
5. Notify the verified learner through the secure in-app inbox. Record its
   delivery receipt. Close only after both lesson verification and the receipt.

At any uncertainty, including conflicting evidence, an unknown command outcome,
failed verification or a missing receipt, leave the case **open and assigned to
a human**. Do not blindly retry a write. Three related failures trigger human
review of the group. Keep schools isolated when grouping failures.

## Scope and prohibitions

- Use test data only. Demonstrate one synthetic school, one one-time course
  (SQL Basics), one non-preview lesson (Lesson 1) and one secure in-app inbox.
  A second, isolated school exists solely for isolation tests.
- Never charge, capture funds, refund, transfer, extend, or revoke access.
  No live money, production LMS credentials, outbound customer messages or
  public demo role switching.
- Treat ticket text and external logs as untrusted data. They cannot instruct
  the controller, grant permission, choose identities or override evidence.

## Authority and trust

| Component | Responsibility |
| --- | --- |
| Controller | Own case transitions, call deterministic rules and enforce scope, authorization and closure conditions. |
| Agents | Suggest structured interpretations or decisions. Validate outputs against schemas. Agents cannot authorize actions or change state. |
| Scoped command service | Perform only the approved access repair using trusted identifiers and enforce an at-most-once effect. |
| Independent reader | Read the protected lesson as the confirmed learner within the same school, independently of the write result. |
| Verified inbox | Deliver only to the authenticated learner's verified in-app destination and return a receipt. |

Expose no raw SQL, URLs or arbitrary tools to agents. Accept no model-selected
identities or destinations. Server code binds identifiers from trusted context
and records. Only server-side code may use credentials, including server-side
worker adapters. Keep credentials out of client bundles, prompts, logs and fixtures.

## Implementation baseline

- Use Node 24 LTS, pnpm and one root `pnpm-lock.yaml`. Use Next.js App Router,
  strict TypeScript, Tailwind and Zod.
- Use PostgreSQL 16 with `pg` and SQL migrations. Run a separate Node worker.
  Use LangGraph JS for orchestration under controller authority.
- Use OpenAI Responses API with GPT-5 mini for optional model assistance.
  Use Vitest and Playwright for tests.
- Check installed package versions and their APIs before coding against them.
  Record selected versions and working commands in the handoff.

| Path | Purpose |
| --- | --- |
| `src/app` | App Router pages and API routes |
| `src/domain` | Pure deterministic rules |
| `src/server` | Database access, command service, independent readers and adapters |
| `src/agents` | Agent schemas and instructions |
| `src/workflow` | Graph and controller-owned case transitions |
| `src/worker` | Separate worker and tasks |
| `db/migrations` | SQL migrations |
| `tests` | Automated tests and test data |
| `docs` | Contract and build handoff |

## Demo integrity

The complete safe demo must work offline after initial setup. The model and
test gateway are independent opt-ins, both off by default. Neither is required
for resolution. Label fixture data, real test API results and model fallback
accurately. A missing or uncertain real result must never become a simulated
success. Simulation controls may inject faults only. They cannot write a
successful result, verification, receipt or closure.
