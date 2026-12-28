# Trinetra · Frontend Architecture

**Step 16 · Next.js 16.5.3 App Router · React 19 · Tailwind CSS v4 · Strict TypeScript**

---

## 1. Architectural Principles

- **Server Components by default:** All route pages (`src/app/**/page.tsx`), data projections (`src/server/*.ts`), and protected lesson content (`src/app/learn/[courseId]/[lessonId]/lesson-body.tsx`) remain Server Components.
- **Minimal Client Islands:** `"use client"` is used only where genuine browser interactivity is required:
  - `src/app/navigation.tsx` — active pathname matching
  - `src/app/loading-link.tsx` — `useLinkStatus()` pending indicator (preserves HTTP 404 status on protected routes by avoiding streaming `loading.tsx`)
  - `src/app/live.tsx` — incremental `after=sequence` polling, visibility pause/resume, backoff, `useTransition` refresh, manual retry
  - `src/app/support/request-form.tsx` — live character count, idempotency-key SHA-256 + `sessionStorage` retry
  - `src/app/ops/decision.tsx` — live server-deadline countdown, double-submit guard, 409 stale-conflict handling
  - `src/app/demo/controls.tsx` — manager-only synthetic scenario launcher and fault injection
  - `src/components/operations/case-queue-client.tsx` — instant search & sort over the server-authorized queue slice
  - `src/components/ui/copy-button.tsx` — accessible clipboard copy with `aria-live="polite"` feedback
  - `src/components/support/verified-seal-once.tsx` — one-time verification animation guard

---

## 2. Directory Layout

```text
public/
  fonts/                      # Self-hosted Geist & Geist Mono .woff2 (zero external requests)
  layers.svg                  # Home hero artwork
src/
  lib/
    cn.ts                     # clsx + tailwind-merge class composition helper
  components/
    ui/
      alert.tsx               # Semantic info/success/warning/error alerts
      badge.tsx               # StatusBadge + CaseStateBadge (icon + label)
      brand.tsx               # TrinetraMark + VerifiedSeal SVG identity
      breadcrumbs.tsx         # Accessible breadcrumb navigation
      copy-button.tsx         # Clipboard copy with live feedback
      empty-state.tsx         # Branded empty state
    support/
      resolution-tracker.tsx  # 6-stage backend-mapped learner progress tracker
      verified-seal-once.tsx  # Non-replaying verification animation wrapper
    operations/
      case-queue-client.tsx   # Client search & sort over authorized cases
  app/
    globals.css               # @font-face, Tailwind v4 @theme tokens, semantic classes
    icon.svg                  # Scalable Trinetra SVG favicon
    layout.tsx                # Role-aware shell, skip link, account badge, footer
    not-found.tsx             # Branded HTTP 404 view
    error.tsx                 # Scoped error boundary with retry
    unavailable.tsx           # Role/auth unavailable state
    live.tsx                  # Real-time incremental event poller
    loading-link.tsx          # Non-streaming route transition indicator
    navigation.tsx            # Role-specific navigation bar
    page.tsx                  # Role-aware home entry
    demo/                     # Local synthetic demo launcher & manager controls
    learn/                    # Learner dashboard & server-only protected SQL lesson
    support/                  # Support submission & live 6-stage resolution tracker
    inbox/                    # Secure notification center
    ops/                      # Operations queue, case investigation, approvals, incidents
```

---

## 3. State Mapping & Real-Time Contract

| Backend `cases.state` | Learner Display (`/support/[id]`) | Operator Badge (`/ops`) | Live Polling (`live.tsx`) |
|---|---|---|---|
| `open`, `reopened` | Request received / checking | Active (`Open` / `Reopened`) | Active (1.5s, `after=sequence`) |
| `identified`, `investigating`, `waiting_payment` | Checking your payment | Active / Pending | Active |
| `awaiting_approval` | Waiting for a school manager | Pending (`Awaiting approval`) | Active |
| `ready`, `executing`, `outcome_unknown`, `verifying` | Checking your lesson access | Active / Error | Active |
| `notice_pending` | Preparing your inbox update | Active (`Notice pending`) | Active |
| `closed` (+ `restored(id)`) | Verified: *Your SQL Basics access is back* | Verified (`Closed`) | Stopped (refreshes on tab revisit) |
| `explained` | Explained without repair | Neutral (`Explained`) | Stopped (refreshes on tab revisit) |
| `handoff` | With school support team | Warning (`Handoff`) | Stopped (refreshes on tab revisit) |
| `needs_identity` | Verify purchase account | Warning (`Needs identity`) | Stopped (refreshes on tab revisit) |

---

## 4. Security Boundaries Preserved

- `LessonBody` uses `import "server-only"`; `CopyButton` receives `SQL_EXAMPLE` only inside `LessonBody` when `probeLesson()` returns `ALLOWED`. Denied HTML and RSC flight payloads contain zero protected SQL.
- All mutations retain `Origin` validation, CSRF tokens (`trinetra_login`, `logoutToken`), `Idempotency-Key` headers, rate limiting, and `Cache-Control: private, no-store`.
- No streaming `loading.tsx` is placed on protected segments, preserving exact HTTP `404` status codes when `notFound()` is called.
- No server-only modules are imported by any Client Component.
