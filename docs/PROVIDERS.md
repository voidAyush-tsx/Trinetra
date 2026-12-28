# Optional integrations · Step 13

The default demo and tests do not require either provider. Use only the
local synthetic school. Do not import a live checkout or real learner data.
The two mode variables are independent outbound opt-ins. A key alone never
enables a provider. Leave both modes on fixture unless the intended outbound
reads or paid model calls have been explicitly authorised.

| PAYMENTS_MODE | MODEL_MODE | Behaviour |
| --- | --- | --- |
| fixture | fixture | Local payment rows and deterministic agent simulation. Normal demo repair and proof. |
| fixture | openai | Local payments and opt-in structured model suggestions for the synthetic learner. A failed model cannot authorise automatic repair. |
| razorpay_test | fixture | Two read-only Test Mode endpoints and local agent simulation. Billing handoff. |
| razorpay_test | openai | Test Mode reads and structured model suggestions. Billing handoff still applies. |

## Local configuration

Use an ignored local environment file or local secret manager. Never put
credentials in chat, committed files, frontend variables, URLs or logs.
Set the same values for both processes and restart both after changes.

- Keep the baseline loopback DATABASE_URL, distinct TEST_DATABASE_URL,
  APP_ORIGIN and random SESSION_SECRET. Use APP_ENV=local, CLOCK_MODE=system,
  ENABLE_DEMO_SIGN_IN=true and ENABLE_DEMO_CONTROLS=false for provider runs.
  Bind the application to 127.0.0.1. Use a separate, clean synthetic
  database or schema per mode. The fixed-clock launcher forces both
  providers to fixture. Normal system time still governs policy and term
  validity. The seed purchase starts 14 January 2027 at 12:00 IST.
- For PAYMENTS_MODE=razorpay_test set RAZORPAY_KEY_ID (rzp_test_ prefix),
  RAZORPAY_KEY_SECRET and a distinct Test Mode RAZORPAY_WEBHOOK_SECRET.
  Set RAZORPAY_ACCOUNT_ID (acc_), RAZORPAY_TEST_ORDER_ID (order_) and
  RAZORPAY_TEST_PAYMENT_ID (pay_) from the **same existing controlled
  Test Mode checkout**. Confirm ownership and mode in the dashboard.
  The trusted server settings link only School A, learner 17, order-88,
  line-88 and SQL Basics, INR 249900 paise. This mapping is a lookup
  instruction. No provider success is seeded or inferred from it.
- For MODEL_MODE=openai set OPENAI_API_KEY and LLM_MODEL=gpt-5-mini.
  This explicitly opts in only School A's seeded learner-17 cases.
  Unbound, anonymous and monitor-only work cannot spend the model budget.
  No browser or agent chooses the provider, credential, record IDs or URL.
  The public model catalogue does not establish access for a specific project.

After authorisation and configuration, run `pnpm db:migrate`, `pnpm db:seed`,
then `pnpm dev` and `pnpm worker` in separate terminals. Open /demo in
separate browser contexts for learner-17 and staff. Submit a synthetic
missing-access request. In /ops inspect the evidence, model activity and
assigned queue. Do not use `pnpm demo` for an external smoke test.

## Payment boundary

The pinned host uses Basic authentication for exactly two GET paths.
Only IDs from server settings enter the encoded path. There is no generic
request method, base URL setting, redirect follow, capture, refund or
checkout operation. Each read has a 750 ms deadline with at most one retry
after 50 ms for network errors, timeouts and 502/503/504, within the existing
1.8 second source budget. A 401/403, 429, incomplete or malformed response
or mismatched link stops the read. Staff see a bounded diagnosis. No upstream
body, customer metadata or credentials are stored as evidence.

The order list is checked against the linked payment detail. The local risk
feed cannot clear a provider payment. Payment creation time does not prove
capture time. Pending refund and dispute state are unknown for these reads.
Even a matching capture is **read-only** and requires billing review. No
fixture payment or fixture job supplies missing provider evidence.

POST /api/webhooks/razorpay is disabled in fixture mode. In Test Mode the
server selects School A before reading the body. It checks the SHA-256 HMAC
over at most 64 KiB of exact bytes before JSON decoding, then validates the
merchant and linked test records. Supported signals are payment.authorized,
payment.captured, payment.failed, order.paid with payment, and refund.created,
refund.processed or refund.failed with a payment reference. Unsupported
events fail closed. A 200 follows a committed event and task or an already
persisted duplicate. Invalid signatures are rejected before parsing, unknown
links are refused, and a storage failure returns 503. The unique event key
includes school, account, mode and x-razorpay-event-id. The mapping hash
prevents an old task from querying a different checkout. Replays only wake
an authoritative read. No tunnel, public listener or dashboard registration
is created. A real external webhook cannot reach this loopback-only app.

## Model boundary

The pinned openai 7.82.1 client uses responses.parse and zodTextFormat,
store=false, the fixed OpenAI API host, no SDK retries, a 20-second request
timeout and at most 1,000 output tokens per call. The controller reserves
up to 12 calls per case, including one possible schema retry per step.
Only closed-vocabulary intake labels, aliases and minimised checks reach
the model. The controller validates planned reads and citations against
the bound records. It never exposes write tools. Staff see aggregate call
attempts, reported input plus output tokens, elapsed milliseconds and
safe degradation reasons. Missing usage is not a zero-cost measurement.
On failure deterministic reads continue and uncertain action goes to review
or a stricter hold. Human approval still requires a fresh database decision.

## Rollback and offline verification

Stop the worker and app. Restore PAYMENTS_MODE=fixture and MODEL_MODE=fixture,
remove provider values from both process environments, and return to the
original fixture namespace. Restart with the Step 10 demo commands. Keep
provider evidence intact. Unprocessed test webhook tasks remain scoped to
their original mode and mapping. Never replay them as fixture payments.

Run `pnpm check:offline` on Linux with Python 3, unshare, iproute2, available
user/network namespaces, installed dependencies and Chromium, and local
PostgreSQL on 127.0.0.1:5433. The wrapper runs the full `pnpm check` tree
with only loopback and a private Unix socket relay to that single database
port. It fails if isolation cannot be established. The provider contracts
use mocked transports and synthetic signatures. A green run is not a
provider smoke test.

## Official references checked

- [Razorpay authentication](https://razorpay.com/docs/api/authentication/),
  [order payments](https://razorpay.com/docs/api/orders/fetch-payments),
  [payment by ID](https://razorpay.com/docs/api/payments/fetch-with-id/)
- [Webhook validation](https://razorpay.com/docs/webhooks/validate-test/),
  [replays](https://razorpay.com/docs/webhooks/replay-events)
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs/),
  [GPT-5 mini](https://developers.openai.com/api/docs/models/gpt-5-mini)
- [LangGraph interrupts and replay](https://docs.langchain.com/oss/javascript/langgraph/interrupts)
