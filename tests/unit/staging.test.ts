import {afterEach,expect,it,vi} from "vitest";
import {parseConfig} from "../../src/server/config";
import {demoEnabled} from "../../src/server/local";
import {measured} from "../../src/server/telemetry";

const staging={APP_ENV:"staging",APP_ORIGIN:"https://stage.internal",SESSION_SECRET:"x".repeat(40),
  DATABASE_URL:"postgresql://user:"+("x".repeat(12))+"@database.internal/trinetra_staging"};
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});

it("keeps staging on synthetic reads and the wall clock with repairs disabled",()=>{
  expect(parseConfig({...staging,REPAIRS_PAUSED:"false"})).toMatchObject({
    REPAIRS_PAUSED:true,CLOCK_MODE:"system",ENABLE_DEMO_CONTROLS:false,ENABLE_DEMO_SIGN_IN:false,
    MODEL_MODE:"fixture",PAYMENTS_MODE:"fixture"});
});
it.each([{ENABLE_DEMO_CONTROLS:"true"},{ENABLE_DEMO_SIGN_IN:"true"},{CLOCK_MODE:"fixture"},
  {APP_ORIGIN:"http://localhost:3000"},{MODEL_MODE:"openai"},{PAYMENTS_MODE:"razorpay_test"},
  {DATABASE_URL:staging.DATABASE_URL+"?sslmode=disable"},{DATABASE_URL:"postgres://localhost/dev"},
  {PGOPTIONS:"-c search_path=public"},{NODE_TLS_REJECT_UNAUTHORIZED:"0"},{OPENAI_API_KEY:"dummy"},
  {RAZORPAY_KEY_SECRET:"dummy"},{LANGSMITH_TRACING:"true"}])("rejects unsafe staging override %#",patch=>{
  expect(()=>parseConfig({...staging,...patch})).toThrow("Invalid configuration");
});
it.each(["K_SERVICE","CLOUD_RUN_JOB","K_REVISION"])("rejects demo access with %s",key=>{
  vi.stubEnv(key,"hosted");
  vi.stubEnv("NODE_ENV","development");
  expect(()=>parseConfig({...staging,APP_ENV:"test",[key]:"hosted"})).toThrow("APP_ENV");
  expect(demoEnabled(new Headers({host:"localhost","x-forwarded-for":"127.0.0.1"}))).toBe(false);
});
it("emits only bounded span fields even on a sensitive exception",async()=>{
  vi.stubEnv("TRINETRA_TELEMETRY","true");
  const log=vi.spyOn(console,"log").mockImplementation(()=>{});
  await expect(measured("task","private-case",()=>{throw Error("private ticket");})).rejects.toThrow();
  const line=log.mock.calls[0][0];
  expect(line).not.toContain("private");
  expect(JSON.parse(line)).toEqual({severity:"ERROR",event:"task",outcome:"error",mode:"fixture",
    durationMs:expect.any(Number),caseRef:expect.stringMatching(/^[a-f0-9]{16}$/),count:1,code:"CHECK_FAILED"});
});
