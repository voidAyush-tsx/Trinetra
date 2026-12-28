# Trinetra · UI/UX & Frontend Audit

**Date:** 2026-12-28  
**Scope:** Step 16 baseline audit of the existing Trinetra MVP (`src/app/*`, `src/server/*` projections, `tests/e2e/*`, `scripts/demo*.ts`)  
**Baseline screenshots:** `.trinetra-ui-review/before/` (20 desktop and mobile captures across learner, operator, and manager journeys)

---

## 1. Existing Strengths

1. **Cohesive brand palette foundation:** Deep teal (`#003332`), warm ivory (`#FAF8EF`), action green (`#006B5C`), mint highlight (`#ACEDC6`), burnt orange (`#AB3D0B`), and dark-surface orange (`#FF894A`) are already established and distinct from generic SaaS templates.
2. **Authoritative server-side security boundaries:** Every protected route checks `viewer()` and role on the server; `LessonBody` is `server-only`; denied responses never leak protected SQL content or hydration data; CSRF tokens, Origin checks, and `Idempotency-Key` headers are properly enforced.
3. **Resilient real-time baseline:** `src/app/live.tsx` already implements incremental `after=sequence` polling, visibility-change pause/resume, exponential backoff, and terminal-state stop with `router.refresh()`.
4. **Zero-scroll mobile discipline:** Existing E2E tests enforce `document.documentElement.scrollWidth <= window.innerWidth` at 390px and `prefers-reduced-motion: reduce`.
5. **Clean SSR-first architecture:** Most routes are Server Components with minimal client JavaScript (`navigation.tsx`, `loading-link.tsx`, `live.tsx`, `request-form.tsx`, `decision.tsx`, `controls.tsx`).

---

## 2. Existing UX, Visual & Engineering Problems

| # | Area | Problem | Severity | User Impact |
|---|------|---------|----------|-------------|
| 1 | **Global Shell & Accessibility** | Missing skip-to-content link, no `not-found.tsx` branded 404 view, no app favicon (`icon.svg`), no role indicator in header, and no structured mobile navigation menu. | High | Keyboard and screen-reader users must tab through header links on every page; 404s fall back to generic Next.js styling; role context is implicit. |
| 2 | **Typography & Font Loading** | `globals.css` references `Inter` without bundling any font, falling back to system `DejaVu Sans`/`Arial`. Numeric columns lack `tabular-nums`, and CSS `capitalize` mangles masked hex references (`Grant-••Ea60cc94`). | High | Inconsistent cross-platform rendering, misaligned numbers/timestamps, and corrupted visual IDs in the Repair Receipt. |
| 3 | **Semantic Colour & Status System** | Almost every status badge (`Open`, `Handoff`, `Awaiting approval`, `Closed`) uses identical pale mint `bg-teal-50 text-teal-900`. No semantic tokens for warning, error, info, pending, or verified states. | High | Operators cannot distinguish urgent handoffs or pending approvals from closed cases in a fast scan. |
| 4 | **Home Page (`/`)** | Signed-in learners see the "Operations" card (which 404s for learners), and staff see "Learn" and "Support" (which 404 for staff). | High | Dead-end clicks and role confusion on the entry screen. |
| 5 | **Demo Launcher (`/demo`)** | Environment status (`Payments`, `Model`, `Clock`) is plain text; manager scenario selector uses an unstyled browser `<select>`; no one-click copy for learner links; no clear 3-minute preparation guide. | Medium | Presenters spend extra time finding and copying URLs and explaining demo modes. |
| 6 | **Live Support Resolution (`/support/[id]`)** | Displays only a single heading and timestamp with no stage progress tracker, no plain-language breakdown of completed checks, no verified badge/animation, and gives equal visual weight to the "Reply to support" form on verified success. | Critical | Learners lack visibility into what Trinetra checked; the signature verification moment feels flat and transactional. |
| 7 | **Learner Dashboard (`/learn`) & Lesson (`/learn/[courseId]/[lessonId]`)** | Active support requests appear as a bare link below the card; SQL lesson lacks syntax highlighting, copy-code button, and structured breadcrumb; locked state on lesson page lacks context. | Medium | Less engaging learning experience; learners with an active request still see the primary "Report missing access" CTA prominently, risking confusion. |
| 8 | **Support Form (`/support`)** | No character counter, no concise explanation of what the school checks, and request history is a plain list of links without status badges or timestamps. | Medium | Learners cannot see remaining characters or current status of prior requests at a glance. |
| 9 | **Secure Inbox (`/inbox`)** | Messages have no timestamps, status badges, case reference tags, or visual distinction between verified restoration confirmations and in-progress updates. | Medium | Harder to trust and cross-reference inbox confirmations against support cases. |
| 10 | **Operations Queue (`/ops`)** | No filter counts, no client-side search/sort over the authorized dataset, no semantic status differentiation, and the active "Grants paused" incident banner looks like an ordinary white card. | High | Operators can miss an active incident pause and cannot quickly locate a specific case suffix during triage or live demo. |
| 11 | **Operator Case Detail (`/ops/cases/[id]`)** | Timeline treats all actors (Intake, Investigator, Verifier, Policy, Repair, Inbox) identically; lost-response recovery is buried inside 11 uniform rows; no structured Investigation Summary grid; Repair Receipt uses `capitalize` on hex IDs; no copy-reference affordance. | High | Slows down investigation comprehension; judges and operators must read every line to verify lost-response recovery and evidence provenance. |
| 12 | **Manager Approvals (`/ops/approvals` & `decision.tsx`)** | Pending proposals lack structured evidence summary (course, term, existing access, evidence age, countdown); decision form has no confirmation guard or clear stale-conflict callout; expired/stale history items are plain text. | High | Managers need clearer decision hierarchy and stronger visual distinction between active proposals, stale refusals, and historical decisions. |
| 13 | **Incident Management (`/ops/incidents/[id]`)** | Metadata (order count, owner, job version, timestamps) is unformatted body text; no pause-status badge; group-vs-individual distinction is a single unstyled sentence. | Medium | Operators and managers lack clear operational hierarchy for a paused incident. |
| 14 | **Live Polling & Hydration (`live.tsx`)** | Polls work well, but lack explicit connection-state badge styling, retry button on outage, and transition-wrapped refreshes; also need to ensure zero hydration/console issues in dev mode. | Medium | Minor UX friction during network interruptions. |
| 15 | **Demo Launcher Ergonomics (`scripts/demo.ts`)** | A stale `.trinetra-demo/lock` after a hard kill blocks startup with a generic message without checking if the PID is dead, heartbeat is stale, and port 3200 is free. | Medium | Confusing recovery after an unexpected crash or terminal close. |

---

## 3. Existing Functionality & Invariants That Must Be Preserved

- **Security & Authorization:** Server-side `viewer()` checks, school isolation, role-based 404/403 responses, CSRF tokens on sign-in/sign-out, Origin validation, `Idempotency-Key` reuse on `/api/cases` and `/api/cases/[id]/replies`, rate limiting, `Cache-Control: private, no-store`.
- **Protected Lesson Boundary:** `LessonBody` remains `server-only`; `FROM library_books;` must never appear in HTML, RSC payload, or client bundle when access is denied or signed out.
- **HTTP 404 Fidelity:** Do not introduce streaming `loading.tsx` files on protected routes that call `notFound()` and must return HTTP 404 (use `LoadingLink` / `useLinkStatus` for pending route feedback).
- **Approved Copy & E2E/Smoke Contracts:**
  - Preserve exact approved inbox success message (`Your SQL Basics access is back. We checked that Lesson 1 opens on your account. Open Lesson 1. If you still see a lock, reply here.`).
  - Preserve key accessible labels and headings used by existing E2E and smoke suites (`Welcome to Trinetra`, `Lesson 1 is locked`, `Report missing access`, `What happened?`, `Send request`, `Your request has been received.`, `Waiting for a school manager`, `Your SQL Basics access is back`, `Open Lesson 1`, `Reply to support`, `Send reply`, `Decision reason`, `Approve once`, `Decline`, `Billing queue`, `Support queue`, `Grants paused`, `Pause lifted`, `Lift pause`, `Reason to resume`, `Review queue`, `Proposals`, `Sign out`, `Start scenario`, `Simulate refund during review`, `Start new learner run`, `Open learner run-`, `View independent lesson check`, `#proof`, `Matched capture · Webhook HTTP 200`, `Simulated timeout after commit`, `Original term active`, `Confirmed delivery and closed case`, `Inspect Lesson 1 permissions`, `Policy v3 · restricted course`, `Grant proposal · stale`, `15 Jan 2027, 12:00 IST`, `Test · Synthetic data`, `Fixture`).
- **No Fabricated Data:** Never invent completion percentages, SLA metrics, unread counts, testimonials, or fake progress.

---

## 4. Route-by-Route Implementation Checklist

- [ ] **Design System & Primitives:** Local Geist & Geist Mono `.woff2` fonts (`next/font/local`), semantic CSS custom properties in `globals.css`, `lucide-react` icons, refined Trinetra SVG logo + `src/app/icon.svg`, reusable `src/components/ui/*` primitives (`Button`, `Badge`, `Card`, `Alert`, `CopyButton`, `EmptyState`, `Breadcrumbs`, `Skeleton`).
- [ ] **Shell & Navigation (`layout.tsx`, `navigation.tsx`, `not-found.tsx`, `error.tsx`, `unavailable.tsx`, `live.tsx`):** Skip-to-content link, role-aware top navigation + mobile drawer, account & role pill, clean footer (hiding internal payments/model config on ordinary learner screens while keeping synthetic-mode disclosure), branded 404/error states, upgraded `Live` component.
- [ ] **Home (`/`):** Role-aware landing—signed-in users see their primary workspace CTA immediately; signed-out users see concise Trinetra overview + workspace cards + local demo sign-in.
- [ ] **Demo Launcher (`/demo`, `controls.tsx`):** Environment status bar, 3-minute demo prep card with separate-context guidance, role-grouped account cards, polished manager scenario controls with one-click copy-link feedback.
- [ ] **Learner Dashboard (`/learn`, `course.tsx`):** Premium SQL Basics course card with refined SVG artwork, clear locked / investigating / restored states, order summary with tabular numerals, active-request tracker banner, and inbox confirmation card.
- [ ] **Protected Lesson (`/learn/[courseId]/[lessonId]`, `lesson-body.tsx`):** Breadcrumb navigation, strong educational typography, syntax-highlighted SQL block with accessible Copy SQL button (client wrapper receiving server-rendered code only when `ALLOWED`), polished locked state.
- [ ] **Support Submission (`/support`, `request-form.tsx`):** Empathetic header, what-we-check summary, owned-course selector, complaint textarea with live character count (`0 / 2,000`), privacy notice, preserved idempotency-key retry flow, structured request history with status badges.
- [ ] **Live Support Resolution (`/support/[id]`):** Trinetra 6-stage resolution tracker mapped to actual backend states & committed events, distinct state presentations, signature SVG verification animation on verified restoration (non-replaying), direct lesson CTA, collapsible/secondary reply form.
- [ ] **Secure Inbox (`/inbox`):** Focused notification center with verified-restoration styling, timestamps, case badges, direct lesson links, and clean empty state.
- [ ] **Operations Workspace (`/ops`):** High-priority incident pause alert banner, filter tabs with live authorized counts, instant search & sort over authorized cases, semantic status badges, responsive desktop table + mobile summary cards.
- [ ] **Operator Case Detail (`/ops/cases/[id]`):** Structured case header with copyable reference, Investigation Summary evidence grid (explicitly noting HTTP 200 = delivery only), highlighted Lost-Response Recovery callout when present, role-differentiated Agent & Service Timeline (Intake / Investigator / Verifier vs deterministic services), polished Repair Receipt (without hex `capitalize` bug), and actionable Handoff Panel.
- [ ] **Manager Approvals (`/ops/approvals`, `decision.tsx`):** Structured proposal cards with material facts, clear Approve/Decline decision hierarchy, live server-deadline countdown, conflict/stale/expired handling, read-only decision history.
- [ ] **Incident Management (`/ops/incidents/[id]`):** Clear pause status header, structured metadata strip, individual masked case cards with evidence timestamps, distinct group-vs-individual guidance, manager-only lift-pause form.
- [ ] **Demo Launcher (`scripts/demo.ts`):** Safe stale-lock detection (verifying dead PID, stale heartbeat, and free port 3200) and clear Node 24 + link recovery messages.
