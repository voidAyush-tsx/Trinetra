import { expect, it } from "vitest";
import { after, fixtureClock, localTime } from "../../src/server/clock";
import { parseConfig } from "../../src/server/config";
import { schoolFixture } from "../../src/server/fixtures";

const env = {
  APP_ENV: "test", CLOCK_MODE: "fixture", APP_ORIGIN: "http://localhost:3000",
  SESSION_SECRET: "x".repeat(32), DATABASE_URL: "postgres://localhost/dev",
  TEST_DATABASE_URL: "postgres://localhost/test",
};

it("permits the fixed clock only with test isolation and fixture providers", () => {
  expect(parseConfig(env).CLOCK_MODE).toBe("fixture");
  expect(() => parseConfig({ ...env, APP_ENV: "local" })).toThrow("CLOCK_MODE");
  expect(() => parseConfig({ ...env, MODEL_MODE: "openai", OPENAI_API_KEY: "dummy" })).toThrow("CLOCK_MODE");
  expect(() => parseConfig({ ...env, PAYMENTS_MODE: "razorpay_test" })).toThrow("CLOCK_MODE");
});

it("uses a repeatable instant, local time and immutable offsets", () => {
  expect(fixtureClock.now().toISOString()).toBe("2027-01-15T06:30:00.000Z");
  expect(localTime(fixtureClock.now())).toMatch(/15 Jan 2027.*12:00 IST/);
  expect(after(fixtureClock, 60_000).toISOString()).toBe("2027-01-15T06:31:00.000Z");
  expect(() => after(fixtureClock, -1)).toThrow();
  expect(localTime(schoolFixture("A").termEnd)).toMatch(/01 Jul 2027.*00:00 IST/);
});

it("produces stable distinct school-scoped synthetic identities", () => {
  expect(schoolFixture("A")).toEqual(schoolFixture("A"));
  expect(schoolFixture("A").primary.lineId).not.toBe(schoolFixture("B").primary.lineId);
});
