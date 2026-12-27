import { describe, expect, it } from "vitest";
import { parseConfig } from "../../src/server/config";

const local = {
  APP_ORIGIN: "http://localhost:3000",
  SESSION_SECRET: "x".repeat(32),
  DATABASE_URL: "postgresql://localhost/trinetra_dev",
  TEST_DATABASE_URL: "postgresql://localhost/trinetra_test",
};

describe("local settings", () => {
  it("uses offline defaults without provider keys", () => {
    expect(parseConfig(local)).toMatchObject({
      APP_ENV: "local", PAYMENTS_MODE: "fixture", MODEL_MODE: "fixture",
      LLM_MODEL: "gpt-5-mini", ENABLE_DEMO_CONTROLS: false, CLOCK_MODE: "system",
    });
  });

  it.each([
    ["PAYMENTS_MODE", "live"],
    ["MODEL_MODE", "live"],
    ["APP_ENV", "production"],
    ["APP_ORIGIN", "https://example.org"],
    ["ENABLE_DEMO_CONTROLS", "yes"],
    ["CLOCK_MODE", "invalid"],
    ["SESSION_SECRET", "short"],
    ["DATABASE_URL", "postgresql://localhost/trinetra_production"],
    ["DATABASE_URL", "postgresql://example.org/trinetra_dev"],
    ["DATABASE_URL", "postgresql://localhost/trinetra_dev?dbname=trinetra_test"],
    ["TEST_DATABASE_URL", local.DATABASE_URL],
    ["TEST_DATABASE_URL", "postgres://other@127.0.0.1:5432/trinetra_dev"],
    ["RAZORPAY_KEY_ID", "rzp_live_invalid"],
  ])("rejects unsafe %s (%s)", (name, value) => {
    expect(() => parseConfig({ ...local, [name]: value })).toThrow(name);
  });

  it("omits invalid values from errors", () => {
    expect(() => parseConfig({ ...local, DATABASE_URL: "private" }))
      .toThrow(/^Invalid configuration: DATABASE_URL$/);
  });

  it("requires the OpenAI key only on opt-in", () => {
    const env = { ...local, MODEL_MODE: "openai" };
    expect(() => parseConfig({ ...env, OPENAI_API_KEY: " " })).toThrow("OPENAI_API_KEY");
    expect(parseConfig({ ...env, OPENAI_API_KEY: "dummy" }).PAYMENTS_MODE).toBe("fixture");
  });

  const gateway = {
    ...local, PAYMENTS_MODE: "razorpay_test", RAZORPAY_KEY_ID: "rzp_test_dummy",
    RAZORPAY_KEY_SECRET: "dummy", RAZORPAY_WEBHOOK_SECRET: "different",
    RAZORPAY_ACCOUNT_ID:"acc_dummy",RAZORPAY_TEST_ORDER_ID:"order_dummy",RAZORPAY_TEST_PAYMENT_ID:"pay_dummy",
  };

  it.each(["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"])(
    "requires %s for the test gateway",
    key => expect(() => parseConfig({ ...gateway, [key]: "" })).toThrow(key),
  );

  it("rejects shared secrets and untrusted link syntax",()=>{
    expect(()=>parseConfig({...gateway,RAZORPAY_WEBHOOK_SECRET:"dummy"})).toThrow("RAZORPAY_WEBHOOK_SECRET");
    expect(()=>parseConfig({...gateway,RAZORPAY_TEST_ORDER_ID:"order_foo/../charges"})).toThrow("RAZORPAY_TEST_ORDER_ID");
  });

  it("keeps the model off when only test payments are configured", () => {
    expect(parseConfig(gateway).MODEL_MODE).toBe("fixture");
  });
});
