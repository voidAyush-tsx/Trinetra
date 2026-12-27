import {afterEach,expect,it,vi} from "vitest";
import * as config from "../../src/server/config";
import {presenter} from "../../src/server/demo-faults";
import * as db from "../../src/server/db";

const headers=new Headers({host:"localhost:3000","x-forwarded-for":"127.0.0.1"});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});
it("requires both flags, a disposable schema and local development even with a loopback host",async()=>{
  const env=config.parseConfig({APP_ORIGIN:"http://localhost:3000",SESSION_SECRET:"x".repeat(32),
    DATABASE_URL:"postgresql://localhost/dev",TEST_DATABASE_URL:"postgresql://localhost/test",
    APP_ENV:"test",CLOCK_MODE:"fixture",ENABLE_DEMO_SIGN_IN:"true",ENABLE_DEMO_CONTROLS:"true"});
  vi.stubEnv("NODE_ENV","development");
  const settings=vi.spyOn(config,"getConfig").mockReturnValue(env);
  const schema=vi.spyOn(db,"query");
  const result=(name:string)=>({command:"SELECT",fields:[],oid:0,rowCount:1,rows:[{name}]});
  schema.mockResolvedValue(result("public"));
  expect(await presenter(headers)).toBe(false);
  schema.mockResolvedValue(result("demo_"+"a".repeat(32)));
  expect(await presenter(headers)).toBe(true);
  settings.mockReturnValue({...env,ENABLE_DEMO_CONTROLS:false});
  expect(await presenter(headers)).toBe(false);
  settings.mockReturnValue({...env,ENABLE_DEMO_SIGN_IN:false});
  expect(await presenter(headers)).toBe(false);
  settings.mockReturnValue(env);
  vi.stubEnv("RENDER","true");
  expect(await presenter(headers)).toBe(false);
  vi.stubEnv("RENDER",undefined);
  vi.stubEnv("NODE_ENV","production");
  expect(await presenter(headers)).toBe(false);
});
