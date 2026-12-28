import "server-only";
import { z } from "zod";

const loopback = ["localhost", "127.0.0.1", "[::1]"];

const databaseUrl = z.string().refine((value) => {
  const url = URL.parse(value);
  // Disallow query overrides (including host and dbname) and ambiguous names.
  return url && ["postgres:", "postgresql:"].includes(url.protocol)
    && loopback.includes(url.hostname) && !url.search && !url.hash
    && /^\/[a-zA-Z_][a-zA-Z_0-9-]{0,62}$/.test(url.pathname)
    && !/(^|[_-])(prod(uction)?|live)([_-]|$)/i.test(url.pathname.slice(1));
});

const stagingDb = z.string().refine(value => {
  const u=URL.parse(value);
  return u && ["postgresql:","postgres:"].includes(u.protocol) && u.username && u.password &&
    !u.search && !u.hash && u.pathname==="/trinetra_staging" &&
    /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.internal$/i.test(u.hostname);
});
export function hosted(env:Record<string,string|undefined>) {
  return ["K_SERVICE","CLOUD_RUN_JOB","K_REVISION","VERCEL","NETLIFY","RENDER","RAILWAY_ENVIRONMENT","FLY_APP_NAME"]
    .some(key=>!!env[key]);
}

const fields = {
  APP_ENV: z.enum(["local", "test", "staging"]).default("local"),
  APP_ORIGIN: z.string(),
  DATABASE_URL: z.string(),
  TEST_DATABASE_URL: z.string().default(""),
  REPAIRS_PAUSED: z.enum(["true","false"]).default("false").transform(v=>v==="true"),
  SESSION_SECRET: z.string().trim().min(32),
  PAYMENTS_MODE: z.enum(["fixture", "razorpay_test"]).default("fixture"),
  MODEL_MODE: z.enum(["fixture", "openai"]).default("fixture"),
  LLM_MODEL: z.literal("gpt-5-mini").default("gpt-5-mini"),
  ENABLE_DEMO_CONTROLS: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  ENABLE_DEMO_SIGN_IN: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  CLOCK_MODE: z.enum(["system", "fixture"]).default("system"),
  OPENAI_API_KEY: z.string().trim().optional(),
  RAZORPAY_KEY_ID: z.string().trim().regex(/^(?:rzp_test_[A-Za-z0-9]{1,80})?$/).optional(),
  RAZORPAY_ACCOUNT_ID: z.string().trim().regex(/^(?:acc_[A-Za-z0-9]{1,80})?$/).optional(),
  RAZORPAY_TEST_ORDER_ID: z.string().trim().regex(/^(?:order_[A-Za-z0-9]{1,80})?$/).optional(),
  RAZORPAY_TEST_PAYMENT_ID: z.string().trim().regex(/^(?:pay_[A-Za-z0-9]{1,80})?$/).optional(),
  RAZORPAY_KEY_SECRET: z.string().trim().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional(),
};

const schema = z.strictObject(fields).superRefine((env, ctx) => {
  function invalid(key: keyof typeof fields) {
    ctx.addIssue({ code: "custom", path: [key], message: "Invalid configuration" });
  }

  if (env.CLOCK_MODE === "fixture" && (env.APP_ENV !== "test" ||
      env.PAYMENTS_MODE !== "fixture" || env.MODEL_MODE !== "fixture")) invalid("CLOCK_MODE");
  const origin=URL.parse(env.APP_ORIGIN);
  if (env.APP_ENV==="staging") {
    if (!origin || origin.origin!==env.APP_ORIGIN || origin.protocol!=="https:" ||
        loopback.includes(origin.hostname)) invalid("APP_ORIGIN");
    if (!stagingDb.safeParse(env.DATABASE_URL).success) invalid("DATABASE_URL");
    if (env.TEST_DATABASE_URL) invalid("TEST_DATABASE_URL");
    if (env.ENABLE_DEMO_SIGN_IN) invalid("ENABLE_DEMO_SIGN_IN");
    if (env.ENABLE_DEMO_CONTROLS) invalid("ENABLE_DEMO_CONTROLS");
    if (env.MODEL_MODE!=="fixture" || env.OPENAI_API_KEY) invalid("MODEL_MODE");
    if (env.PAYMENTS_MODE!=="fixture" || Object.entries(env).some(([k,v])=>k.startsWith("RAZORPAY_") && v))
      invalid("PAYMENTS_MODE");
    return;
  }
  if (!origin || !loopback.includes(origin.hostname) || origin.origin!==env.APP_ORIGIN ||
      !["http:","https:"].includes(origin.protocol)) invalid("APP_ORIGIN");
  if (!databaseUrl.safeParse(env.DATABASE_URL).success) invalid("DATABASE_URL");
  if (!databaseUrl.safeParse(env.TEST_DATABASE_URL).success) invalid("TEST_DATABASE_URL");
  const dev = URL.parse(env.DATABASE_URL);
  const test = URL.parse(env.TEST_DATABASE_URL);
  if (dev && test && dev.pathname === test.pathname) invalid("TEST_DATABASE_URL");
  if (env.MODEL_MODE === "openai" && !env.OPENAI_API_KEY) invalid("OPENAI_API_KEY");
  if (env.PAYMENTS_MODE === "razorpay_test") {
    if (!env.RAZORPAY_KEY_ID) invalid("RAZORPAY_KEY_ID");
    if (!env.RAZORPAY_KEY_SECRET) invalid("RAZORPAY_KEY_SECRET");
    if (!env.RAZORPAY_ACCOUNT_ID) invalid("RAZORPAY_ACCOUNT_ID");
    if (!env.RAZORPAY_TEST_ORDER_ID) invalid("RAZORPAY_TEST_ORDER_ID");
    if (!env.RAZORPAY_TEST_PAYMENT_ID) invalid("RAZORPAY_TEST_PAYMENT_ID");
    if (env.RAZORPAY_WEBHOOK_SECRET === env.RAZORPAY_KEY_SECRET) invalid("RAZORPAY_WEBHOOK_SECRET");
    if (!env.RAZORPAY_WEBHOOK_SECRET) invalid("RAZORPAY_WEBHOOK_SECRET");
  }
});

export function parseConfig(source: Record<string, string | undefined>) {
  // Only read application settings. Report field names without their values.
  if (hosted(source) && source.APP_ENV!=="staging") throw Error("Invalid configuration: APP_ENV");
  if (source.APP_ENV==="staging" && (source.PGOPTIONS || source.NODE_TLS_REJECT_UNAUTHORIZED==="0" ||
      source.LANGCHAIN_TRACING_V2==="true" || source.LANGSMITH_TRACING==="true" ||
      source.LANGSMITH_API_KEY || source.LANGCHAIN_API_KEY))
    throw Error("Invalid configuration: staging overrides");
  const selected = Object.fromEntries(Object.keys(fields).map(key => [key, source[key]]));
  const result = schema.safeParse(selected);
  if (!result.success) {
    const keys = result.error.issues.map(issue => issue.path[0]);
    throw new Error(`Invalid configuration: ${[...new Set(keys)].join(", ")}`);
  }
  return Object.freeze({...result.data, REPAIRS_PAUSED:result.data.APP_ENV==="staging" || result.data.REPAIRS_PAUSED});
}

const runtime = globalThis as typeof globalThis & { trinetraConfig?: ReturnType<typeof parseConfig> };

export function getConfig() {
  return runtime.trinetraConfig ??= parseConfig(process.env);
}

export function getDemoModes() {
  const config = getConfig();
  return {
    testEnvironment: config.APP_ENV === "test",
    fixedClock: config.CLOCK_MODE === "fixture",
    fixturePayments: config.PAYMENTS_MODE === "fixture",
    fixtureModel: config.MODEL_MODE === "fixture",
    demoControls: config.ENABLE_DEMO_CONTROLS,
  };
}
