# Trinetra · Design System

**Team Avid · Ayush Ranjan and Vidha Singh Chauhan**  
Source of truth for the Step 16 Trinetra visual language, tokens, typography, iconography, motion, and accessibility rules.

---

## 1. Design Principles

1. **Answer three questions in the first ten seconds:** *Where am I? What is happening? What should I do next?*
2. **Evidence over decoration:** Every colour, badge, icon, and container communicates real server-verified state—never fake metrics, decorative gradients, or simulated progress.
3. **Honest uncertainty:** Pending approvals, failed verification checks, and manual handoffs are visually distinct from confirmed restorations.
4. **Accessible by default:** WCAG 2.2 AA contrast, keyboard-only navigation, visible focus rings, `prefers-reduced-motion`, and non-colour status indicators (icon + text).

---

## 2. Colour System (`src/app/globals.css`)

### Brand Foundation

| Token | Hex | Role |
|---|---|---|
| `--color-teal-950` | `#003332` | Primary deep teal — shell header, dark course hero, Repair Receipt header, primary ink |
| `--color-ivory-50` | `#FAF8EF` | Warm ivory — application canvas background |
| `--color-teal-800` | `#006B5C` | Primary action green — buttons, links, verified checkpoints, focus ring |
| `--color-teal-100` | `#ACEDC6` | Mint highlight — active nav on dark header, eye mark outline, dark-bg focus ring |
| `--color-amber-900` | `#AB3D0B` | Burnt orange — warning text, expiry countdowns, handoff accents |
| `--color-amber-500` | `#FF894A` | Dark-background emphasis — eye mark rays, SQL keyword highlight, synthetic indicator dot |

### Semantic Surfaces & Status Tones

| Semantic Tone | Surface / Fill | Ink / Border | Usage |
|---|---|---|---|
| `verified` | `#EDF9F2` (`teal-50`) | `#003332` / `#C3EED4` | Closed & verified restoration, Allowed lesson proof, active original term |
| `active` | `sky-50` | `sky-950` / `sky-200` | Open, investigating, verifying, notice pending, reopened |
| `pending` | `#FFF6F1` (`amber-50`) | `#5C1E04` / `amber-900/25` | Awaiting manager approval, waiting payment, expiry countdown |
| `warning` | `#FDE8DC` (`amber-100`) | `#5C1E04` / `amber-900/30` | Manual handoff (Billing / Course admin / Support), grants paused, stale proposal |
| `error` | `red-50` | `red-950` / `red-200` | Outcome unknown, unrecoverable error alerts |
| `neutral` | `slate-100` | `slate-800` / `slate-200` | Explained without repair, archived records, service actors |

Status is **never** communicated by colour alone—every `StatusBadge` and `CaseStateBadge` pairs a Lucide icon with an explicit text label.

---

## 3. Typography

- **Primary Sans:** Local self-hosted **Geist** variable `.woff2` (`public/fonts/geist-latin.woff2` + `geist-latin-ext.woff2`, weights `100–900`, `font-display: swap`), with full Indian Rupee (`₹`, `U+20B9`) coverage and `tabular-nums` alignment. Zero external font requests at build or runtime.
- **Monospace:** Local self-hosted **Geist Mono** variable `.woff2` (`public/fonts/geist-mono-latin.woff2` + `geist-mono-latin-ext.woff2`) for SQL code blocks, masked case/order/grant/receipt references, and countdowns.

| Role | Class / Style |
|---|---|
| Eyebrow | `.eyebrow` (`12px`, `600`, uppercase, `0.12em` tracking, `teal-800`) |
| Page Title | `.title` (`24px` mobile / `30px` desktop, `700`, tight tracking, `teal-950`) |
| Section Heading | `.section-heading` (`18px` / `20px`, `700`, `teal-950`) |
| Body | `14px–16px`, `line-height: 1.5–1.75`, `slate-700` |
| Operational Refs | `.mono-ref` (`Geist Mono`, `12px`, `600`, `tabular-nums`, never `capitalize`) |

---

## 4. Spacing, Geometry & Iconography

- **Spacing:** 8px baseline with 4px subdivisions (`p-4`/`p-5`/`p-6`/`p-7`, `gap-3`/`gap-4`/`gap-6`, `max-w-6xl` shell).
- **Radii:** Restrained `8px–12px` (`rounded-lg` for buttons/inputs/alerts, `rounded-xl` for cards/surfaces, `rounded-md` for badges).
- **Icons:** `lucide-react` with consistent stroke width and `aria-hidden="true"` on decorative/paired icons. Zero emoji application icons.
- **Brand Identity:** `TrinetraMark` SVG (`src/components/ui/brand.tsx`), `src/app/icon.svg` favicon, and `VerifiedSeal` (three connected observation checkpoints resolving into a verified checkmark).

---

## 5. Motion Guidelines

- **Fast interactions:** `150ms` (`--motion-fast`, `cubic-bezier(0.2, 0, 0, 1)`) for buttons, links, hover, focus.
- **Standard transitions:** `220ms` (`--motion-base`) for state cards and alerts.
- **Signature Verification Animation (`VerifiedSealOnce`):** Draws the verified checkmark and pulses the three checkpoints once per case (`sessionStorage` guarded so page refreshes do not replay it). Triggered strictly after authoritative server verification (`restored(id) === true`).
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables all animations and transitions globally.
