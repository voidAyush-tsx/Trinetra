# Trinetra · Private staging proposal

**No cloud resources were created.** No deployment, image push, IAM change, public endpoint or provider call was made. This package is for private infrastructure rehearsal with isolated synthetic data only. The fast two-process demo remains [local](docs/README-DEMO.md).

## Release decision and cost

Keep the service inaccessible. The image allows only exact GET /api/health and GET /api/ready requests. Other paths, including sign-in, webhooks, faults, application pages and mutations, return 404 before Next routing. Headers cannot create an identity. Even an authenticated Cloud Run invoker cannot use the product yet. The staging worker forces the repair pause and accepts fixture sources only.

Before **any** provisioning, obtain written approvals from the budget owner for a capped rehearsal window, platform and security owners for identities, secrets, network and rollback, the data owner for synthetic scope and deletion, and the DBA for migrations, backups and restore tests. Set a regional estimate, alerts, execution quotas and a named shutdown owner. Budget alerts alone do not stop spend. Require a separate release review before lifting the application gate. Verify actual authenticated subject-to-account mapping, school-bound access on every read and write, tenant isolation under worker replay, logout and revocation. A school email, proxy header or demo slot is insufficient.

Proposed sizing for estimation, excluding discounts and free tiers:

- Web starts at zero, one vCPU, 512 MiB, concurrency four, at most two instances. Cold starts include runtime validation, Next startup and the first TLS connection. Estimate request compute and request charges using measured traffic. No background work runs on a web request.
- Schedule one **single-task** drain every five minutes for low-cost testing. A 30-day month means 8,640 starts. At one vCPU and 512 MiB the [Cloud Run job billing minimum](https://cloud.google.com/run/pricing) implies at least 518,400 vCPU-seconds and 259,200 GiB-seconds for that schedule. Multiply by regional prices. A one-minute schedule costs up to five times as many minimum-duration starts. A continuously provisioned 1-vCPU worker for interactive latency would reserve 2,592,000 vCPU-seconds per 30 days. Price it separately before selecting it.
- A due task can wait nearly a full interval plus startup and backlog. The drain stops claiming after 40 seconds, 20 iterations or an empty queue. Each iteration handles at most one monitor item and one workflow task. Delayed probes and approvals can span several executions. Five-minute scheduling cannot guarantee a five-minute approval turnaround. Use the local worker for the timed demo. The job consumes queued monitor tasks. It does not run the local periodic discovery scan.
- Include continuously allocated PostgreSQL, HA if selected, backups, PITR storage, private networking, DNS, scheduler, registry, build compute, Secret Manager reads, logs, metrics and egress. No model or payment budget is needed. Get an updated quote before approval.

## Reproduce locally

From the repository root with Docker BuildKit, a local postgres:16 image, Python 3 and OpenSSL:

```bash
docker build -t trinetra:private-local .
python3 scripts/staging-smoke.py
python3 scripts/check-secrets.py --image
```

Use a fresh local tag if a previous unrelated image uses this name, updating both test scripts consistently. The base is Node 24.24.0 bookworm-slim by digest. Both dependency installs use pnpm 12.16.1 and the frozen lock. The optional BuildKit context `--build-context packages=/path/to/clean-cache` expects a pnpm v11 store under v11 and the corresponding public registry metadata under cache/pnpm/v12. Supply only trusted package data. The default needs the public registry. Never supply project env files or build arguments with credentials.

The smoke test uses a new internal Docker network, no published ports, a temporary TLS certificate and an empty PostgreSQL database in memory. It exercises non-root execution, the PORT override, negative configuration, private gate, migration replay, readiness before and after migration, two drains, outage and SIGTERM. It uses the database owner for this disposable test only. The scanner checks known configured secret values and selected credential patterns without printing matches. It inspects tracked working files, image history/config and exported application files, including .next. Vendored dependencies receive exact-value checks only. This is a disclosure check, not a guarantee about all possible secrets or deleted layers.

## Environment matrix

| Setting | Local rehearsal | Private web, drain and one-off migration |
| --- | --- | --- |
| APP_ENV / NODE_ENV | test / development | staging / production |
| APP_ORIGIN | http://127.0.0.1:3200 | HTTPS origin only, e.g. https://web.internal |
| DATABASE_URL | loopback development DB | Role-specific secret URI with user and password, host ending in .internal, database trinetra_staging, no query or fragment |
| TEST_DATABASE_URL | Distinct loopback test DB | Unset |
| SESSION_SECRET | Ephemeral random value | Required, at least 32 random bytes encoded as hex, separate synthetic secret per workload |
| NODE_EXTRA_CA_CERTS | Unset | Mount the trusted CA at /var/run/trinetra/ca.crt before Node starts |
| PORT | Local launcher uses 3200 | Cloud Run injects the web port, container default 8080 on 0.0.0.0. Jobs open no port |
| CLOCK_MODE | fixture | system |
| ENABLE_DEMO_SIGN_IN / ENABLE_DEMO_CONTROLS | true / true | false / false |
| PAYMENTS_MODE / MODEL_MODE | fixture / fixture | fixture / fixture |
| REPAIRS_PAUSED | false unless explicitly paused | Forced true even if configured false |
| TRINETRA_TELEMETRY | Optional true | Automatic |
| OPENAI_API_KEY, RAZORPAY_* and LangSmith credentials | Empty | Absent. No gateway, model or remote tracing configuration |
| PGOPTIONS | Disposable schema | Absent. Disallow TLS overrides and external tracing |

The image runs as node. Keep its entrypoint and select **web**, **worker** or **migrate** via the container argument. Use Secret Manager [service bindings](https://cloud.google.com/run/docs/configuring/services/secrets) and [job bindings](https://cloud.google.com/run/docs/configuring/jobs/secrets), pinned to reviewed versions. No credentials in source, build context, layers, command arguments or logs. Set secret access at individual secret scope. Use workload identities without downloadable service-account keys. Rotate with an overlap window and revoke obsolete versions after rollback testing.

## Private topology and checklist

1. Create nothing until the approval gate is signed. Use a dedicated non-production project, private DNS and isolated PostgreSQL 16 with a separate synthetic dataset. Never copy a production snapshot. Require [encrypted connections](https://cloud.google.com/sql/docs/postgres/configure-ssl-instance) and a server certificate whose SAN matches the configured private name. The client verifies the chain and hostname. Validate this name with the selected database provider before provisioning.
2. Require [internal ingress](https://cloud.google.com/run/docs/securing/ingress) **and** [authenticated invocation](https://cloud.google.com/run/docs/authenticating/overview). Audit inherited permissions. No allUsers, allAuthenticatedUsers, public load balancer or identity header shortcuts. Initially grant no user access. Use [direct VPC egress](https://cloud.google.com/run/docs/configuring/vpc-direct-vpc), deny internet egress and allow only required internal DNS, PostgreSQL and approved platform paths. Verify from authorized and unauthorized networks.
3. Use separate web, drain, migration and scheduler identities. Web needs read access to migration ledgers for probes. Drain needs ledger reads, scoped synthetic workflow, task and checkpoint DML, no DDL. Deny enrolment writes in staging at the database too. Only the migration identity can create schema objects. Ensure all three roles resolve the same dedicated schema via role search_path and remove untrusted CREATE privileges. Grant scheduler only execution on the drain job. Keep migration execution with the release operator. Test grants explicitly before any real use.
4. Budget five connections per process. Two web instances, one drain and one migration can use 20 connections. Add headroom for overlapping revisions, job overlap, maintenance and recovery. Set server-side connection limits. Enable encrypted backups and PITR. Test an isolated restore, recovery point and recovery time before migration.
5. Build locally, scan and review the pinned image and dependency inventory. Future release owners must separately approve registry publication and record the immutable digest, prior revision, prior job configuration, secret versions and migration checksums.
6. Run migrate once with exclusive release ownership. Numbered migrations use the advisory lock and per-file transactions. The migrator initializes LangGraph tables separately. Readiness checks the exact application history and checkpoint versions 0–5 for checkpoint-postgres 1.2.0. A missing or different manifest fails readiness and blocks the drain. No seed or schema reset runs at startup.
7. Validate the new private revision with probes from the authorized network. Confirm an expired credential, unsigned request, fake identity header and every demo path fail closed. Check database isolation, clock, worker stop/restart, bounded lease recovery, logs and alerts. Leave the schedule paused until explicitly approved.

## Proposed commands for a future approved operator

**Review examples only. Do not run now.** These assume an approved private project and existing identities, network, database, private registry digest and versioned secrets. Set PROJECT, REGION, IMAGE (by digest), VPC, SUBNET, ORIGIN, WEB_SA, DRAIN_SA, MIGRATOR_SA and SCHEDULER_SA from the change record. Use explicit project selection. Each secret variable below denotes a Secret Manager reference including a numeric version, never its contents. DB roles, CA trust, organization policy and IAM must already be verified. The flags do not repair an existing permissive IAM policy.

```bash
common=(--project="$PROJECT" --region="$REGION" --image="$IMAGE"
  --network="$VPC" --subnet="$SUBNET" --vpc-egress=all-traffic
  --cpu=1 --memory=512Mi
  --set-env-vars="APP_ENV=staging,APP_ORIGIN=$ORIGIN,CLOCK_MODE=system,MODEL_MODE=fixture,PAYMENTS_MODE=fixture,ENABLE_DEMO_CONTROLS=false,ENABLE_DEMO_SIGN_IN=false,REPAIRS_PAUSED=true,NODE_EXTRA_CA_CERTS=/var/run/trinetra/ca.crt")
gcloud run jobs deploy trinetra-migrate "${common[@]}" --args=migrate \
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=300s \
  --service-account="$MIGRATOR_SA" \
  --set-secrets="DATABASE_URL=$MIGRATOR_DB,SESSION_SECRET=$MIGRATOR_SESSION,/var/run/trinetra/ca.crt=$CA"
gcloud run jobs execute trinetra-migrate --project="$PROJECT" --region="$REGION" --wait
```

Stop here on any failure or manifest mismatch. Verify the schema with the DBA before preparing either runtime. For the first release keep every invoker denied. For subsequent releases use a zero-traffic candidate until the rollout review.

```bash
gcloud run deploy trinetra-private "${common[@]}" --args=web --port=8080 \
  --ingress=internal --no-allow-unauthenticated --concurrency=4 --min-instances=0 --max-instances=2 \
  --service-account="$WEB_SA" \
  --set-secrets="DATABASE_URL=$WEB_DB,SESSION_SECRET=$WEB_SESSION,/var/run/trinetra/ca.crt=$CA"
gcloud run jobs deploy trinetra-drain "${common[@]}" --args=worker \
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=90s \
  --service-account="$DRAIN_SA" \
  --set-secrets="DATABASE_URL=$DRAIN_DB,SESSION_SECRET=$DRAIN_SESSION,/var/run/trinetra/ca.crt=$CA"
gcloud run jobs execute trinetra-drain --project="$PROJECT" --region="$REGION" --wait
```

For updates add `--no-traffic` to the web deploy command. After a separate scheduling approval, the [Scheduler job](https://cloud.google.com/run/docs/execute/jobs-on-schedule) can invoke the Google API with a scoped OAuth identity. Creating this schedule enables runs.

```bash
gcloud scheduler jobs create http trinetra-tick --project="$PROJECT" --location="$REGION" \
  --schedule='*/5 * * * *' --time-zone=UTC --http-method=POST \
  --uri="https://run.googleapis.com/v2/projects/$PROJECT/locations/$REGION/jobs/trinetra-drain:run" \
  --oauth-service-account-email="$SCHEDULER_SA"
```

## Operational signals

The OpenTelemetry SDK uses an application-only span processor with an allowlist. It writes JSON to stdout without network export. Collect those fields in Cloud Logging. Graph nodes, approval pause, HTTP results, leased task, grant, read-back, message, drain and heartbeat use bounded names. Case references are truncated hashes for log correlation only. Never add case, learner, operation, school, path, raw exception or free-text fields to metric labels. Disable request-body capture, provider debug logs and prompt tracing. Exclude sensitive request metadata in platform logging policy. Restrict log access to incident responders.

These are **proposed** policies. No alert backend, reconciliation exporter or paging channel is provisioned. Use low-cardinality outcome counts and duration histograms from logs plus read-only, scoped ledger checks. The independent wrong-grant audit is a prerequisite for any future write-enabled release.

| Signal | Threshold and response |
| --- | --- |
| Queue age | Oldest due, incomplete unleased workflow or monitor task over 10 min for two samples. Exclude future waits. Check schedule, expired leases, locks and DB capacity |
| Failed probes | Two consecutive readiness failures or one persistent denied paid lesson after retries. Keep service gated or case open and assign course admin |
| Unknown write | Any OUTCOME_UNKNOWN or unresolved commit timeout. Page immediately, freeze, inspect the operation and exact enrolment |
| Duplicate attempts | Three duplicate attempts in ten minutes or any repeated successful effect. Inspect delivery retries and operation uniqueness |
| Missing heartbeat | No drain heartbeat within 12 min during scheduled operation, or a failed execution. Inspect scheduler, identity and migration ledgers |
| Wrong grant | One operation with mismatched school, account, order line, term or missing authorization. Immediately pause, preserve evidence and page security and school owner |

## Emergency stop and rollback

Staging forces REPAIRS_PAUSED. Setting it false cannot unlock staging. In a permitted local workflow use REPAIRS_PAUSED=true at process start or have the authorized DBA set schools.repair_paused=true for exactly the affected school using a parameterized transaction. Verify the affected row count is one. The locked grant and notice paths recheck pauses. Investigation, evidence collection and audit writes can continue. Never replay a batch, revoke access automatically or retry an uncertain external effect.

1. Pause the scheduler if the drain itself is unhealthy. Stop new claims and allow in-flight operations to finish or lose their leases. [Cloud Run termination](https://cloud.google.com/run/docs/container-contract) can interrupt a task. The 12-second lease and commit fence protect takeover. Read the exact operation key, original-term enrolment, proposal consumption, latest lesson proof and inbox receipt before resuming. Continue verified commits at verification or delivery only. Escalate uncertainty. Require fresh evidence and policy for any proven absence.
2. Verify the old image can read **the installed migration history**. The current readiness gate requires exact checksums and version count. For a schema change, prepare a tested rollback image containing the previous application and the compatible new migration manifest in advance. Use expand-only changes and defer destructive cleanup. If no compatible revision exists, keep traffic closed and roll forward with a reviewed fix. Never edit applied SQL, truncate history or run destructive down migrations.
3. For compatible revisions, use [revision rollback](https://cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration). Jobs have their own image and configuration. Restore both from the prior approved record.

```bash
gcloud scheduler jobs pause trinetra-tick --project="$PROJECT" --location="$REGION"
gcloud run services update-traffic trinetra-private --project="$PROJECT" --region="$REGION" \
  --to-revisions="$SAFE_REVISION=100"
gcloud run jobs update trinetra-drain --project="$PROJECT" --region="$REGION" --image="$SAFE_IMAGE"
```

4. Check readiness, access denials, secret versions, DB rights and one empty drain. Compare counts before and after. Obtain incident-owner approval before re-enabling the schedule. If data recovery is needed, restore into a separate private database and reconcile affected records under DBA supervision.

## Retention and deletion proposal

Use synthetic data only. Propose seven days for transient requests, triggers and graph checkpoints after terminal state, 30 days for redacted audit, receipts and operational logs, and a 30-day backup expiry. Obtain school and privacy approval before activation. Keep open-case records and explicit holds until released. No automatic purge is installed.

For a school-specific deletion, verify the requester and scope, pause its intake and claims, invalidate sessions and drain leases. Inventory school-scoped case IDs and task thread keys **before** deleting parent rows. Remove checkpoint writes, blobs and checkpoints by those exact threads. With an approved, tested transaction delete dependent workflow, review, event, evidence, inbox, incident and synthetic purchase records in foreign-key order using school predicates. Include aliases, credentials and exported evidence. Verify zero remaining scoped rows and unchanged counts for other schools. Retain only a non-identifying completion record. Block backup reintroduction by reapplying the deletion register on restore until all backups expire.

## Validation boundary

Local verification covered synthetic browser and worker recovery, Docker startup, private route blocking, PostgreSQL TLS, two migration runs, two empty scheduled-style drains, readiness failure, shutdown and a bounded secret scan. Cloud IAM, private routing, managed certificates, separate database-role grants, actual scheduling, cost, cold starts, backups, paging, tenant erasure and production identity are untested. External providers remain disabled. No cloud resources were created.
