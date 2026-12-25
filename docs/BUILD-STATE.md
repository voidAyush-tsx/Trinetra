# TRINETRA build state

**Step 01 complete · 2026-12-25.** Read [the build contract](TRINETRA.md)
and the next numbered prompt before continuing. Step 02 has not started.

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
