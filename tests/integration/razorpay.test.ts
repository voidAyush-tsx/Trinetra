import type {ModelPort} from "../../src/agents/provider";
import {createHmac} from "node:crypto";
import {it,expect,vi} from "vitest";
import {learner,login} from "./learner-fixture";
import * as config from "../../src/server/config";
import {schoolFixture} from "../../src/server/fixtures";
import {query} from "../../src/server/db";
import {POST} from "../../src/app/api/webhooks/razorpay/route";
import {processMonitor} from "../../src/server/monitor";
import {listOwnedOrderLines,merchantLine} from "../../src/server/adapters/school";
import {fetchPayment,listPaymentsForOrder} from "../../src/server/adapters/payments";
import {decideCase} from "../../src/server/cases";
import {activity} from "../../src/server/activity";
import {runOne} from "../../src/workflow/tasks";

const a=schoolFixture("A"),b=schoolFixture("B");
const settings={PAYMENTS_MODE:"razorpay_test" as const,RAZORPAY_KEY_ID:"rzp_test_example",
  RAZORPAY_KEY_SECRET:"mock-key",RAZORPAY_WEBHOOK_SECRET:"mock-hook",RAZORPAY_ACCOUNT_ID:"acc_Test",
  RAZORPAY_TEST_ORDER_ID:"order_Test",RAZORPAY_TEST_PAYMENT_ID:"pay_Test"};
const payment={id:"pay_Test",entity:"payment",order_id:"order_Test",account_id:"acc_Test",
  amount:249900,currency:"INR",status:"captured",captured:true,amount_refunded:0,
  created_at:1700000000,email:"canary@example.invalid"};
const event={entity:"event",event:"payment.captured",account_id:"acc_Test",payload:{payment:{entity:payment}}};
const body=JSON.stringify(event,null,2);
function send(raw=body,signed=raw) {
  const signature=createHmac("sha256",settings.RAZORPAY_WEBHOOK_SECRET).update(signed).digest("hex");
  return POST(new Request("http://localhost/api/webhooks/razorpay",{method:"POST",body:raw,
    headers:{"x-razorpay-signature":signature,"x-razorpay-event-id":"evt_test"}}));
}
function gateway() {
  const original=config.getConfig();
  const enabled={...original,...settings,CLOCK_MODE:"system" as const};
  const mode=vi.spyOn(config,"getConfig").mockReturnValue(enabled);
  const transport=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("Unexpected mock request"));
  return {original,mode,enabled,transport};
}
const page=(p:object)=>Response.json({entity:"collection",count:1,items:[p]});
const counts=async()=> (await query(`SELECT
  (SELECT count(*)::int FROM webhook_events WHERE provider_mode='razorpay_test') events,
  (SELECT count(*)::int FROM monitor_tasks) tasks,
  (SELECT count(*)::int FROM operations) grants`)).rows[0];

it("rejects disabled, altered raw bytes, malformed signed JSON, size, account and link mismatches",async()=>{
  expect((await send()).status).toBe(404);
  const {transport}=gateway();
  expect((await send(body,"bad")).status).toBe(401);
  expect((await send(body+" ",body)).status).toBe(401);
  expect((await send("{","bad")).status).toBe(401);
  expect((await send("{")).status).toBe(400);
  expect((await send("x".repeat(65537))).status).toBe(413);
  expect((await send(body.replace("acc_Test","acc_other"))).status).toBe(403);
  expect((await send(body.replace("pay_Test","pay_other"))).status).toBe(403);
  expect(await counts()).toEqual({events:0,tasks:0,grants:0});
  expect(transport).not.toHaveBeenCalled();
});

it("rolls back the receipt if the durable task cannot commit",async()=>{
  gateway();
  await query("ALTER TABLE monitor_tasks ADD CONSTRAINT simulated_failure CHECK(event_id IS NULL)");
  expect((await send()).status).toBe(503);
  expect(await counts()).toEqual({events:0,tasks:0,grants:0});
});

it("deduplicates signed deliveries and re-reads a late capture as refunded without fixture substitution",async()=>{
  const {transport,original,mode,enabled}=gateway();
  expect((await Promise.all([send(),send()])).map(r=>r.status)).toEqual([200,200]);
  expect(await counts()).toEqual({events:1,tasks:1,grants:0});
  mode.mockReturnValue(original);
  expect(await processMonitor(a.schoolId)).toBe(false);
  mode.mockReturnValue({...enabled,RAZORPAY_TEST_PAYMENT_ID:"pay_changed"});
  expect(await processMonitor(a.schoolId)).toBe(false);
  mode.mockReturnValue(enabled);
  const current={...payment,status:"refunded",amount_refunded:249900};
  transport.mockResolvedValueOnce(page(current)).mockResolvedValueOnce(Response.json(current));
  expect(await processMonitor(a.schoolId)).toBe(true);
  expect(await processMonitor(a.schoolId)).toBe(false);
  const {rows:[c]}=await query("SELECT * FROM cases WHERE monitor_only");
  expect(c).toMatchObject({school_id:a.schoolId,state:"handoff",handoff_team:"billing"});
  const view=await activity(await login(2),c.id,c.event_count);
  expect(view.receipt[0][1]).toContain("refund recorded");
  expect(await counts()).toEqual({events:1,tasks:1,grants:0});
  const stored=(await query("SELECT * FROM webhook_events WHERE provider_mode='razorpay_test'")).rows;
  expect(JSON.stringify([stored,view])).not.toMatch(/canary|pay_Test|order_Test|mock-key|mock-hook/);
});

it("uses only linked GETs, preserves unknown risk and hands a test capture to billing",async()=>{
  const {transport}=gateway();
  transport.mockResolvedValueOnce(page(payment)).mockResolvedValueOnce(Response.json(payment));
  await query("INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'workflow',now()-interval '1 minute')",[a.schoolId,a.caseId]);
  expect(await runOne()).toBe(true);
  expect(transport.mock.calls.map(([url])=>url)).toEqual([
    "https://api.razorpay.com/v1/orders/order_Test/payments","https://api.razorpay.com/v1/payments/pay_Test"]);
  for(const [,options] of transport.mock.calls) expect(options).toMatchObject({method:"GET",redirect:"error",
    cache:"no-store",headers:{Authorization:"Basic "+Buffer.from("rzp_test_example:mock-key").toString("base64")}});
  const {rows:[c]}=await query("SELECT * FROM cases WHERE school_id=$1 AND id=$2",[a.schoolId,a.caseId]);
  expect(c).toMatchObject({state:"handoff",handoff_team:"billing"});
  const {rows:[e]}=await query("SELECT value FROM evidence WHERE school_id=$1 AND case_id=$2",[a.schoolId,a.caseId]);
  expect(e.value).toMatchObject({risk:null,capture:{captured:true,refundPending:null,disputed:null}});
  expect(JSON.stringify(e)).not.toMatch(/canary|pay_Test|order_Test|mock-key|mock-hook/);
  expect((await counts()).grants).toBe(0);
});

it("rejects an unbound caller, another tenant, another order and changed detail",async()=>{
  const {transport}=gateway();
  const other=await merchantLine(b.schoolId,b.primary.orderId);
  expect(await listPaymentsForOrder(other!)).toMatchObject({kind:"unknown",reason:"LINK_MISMATCH"});
  const second=await merchantLine(a.schoolId,a.purchases[1].orderId);
  expect(await listPaymentsForOrder(second!)).toMatchObject({kind:"unknown",reason:"LINK_MISMATCH"});
  expect(transport).not.toHaveBeenCalled();
  const owned=await listOwnedOrderLines(learner);
  if(owned.kind!=="known") throw Error();
  transport.mockResolvedValueOnce(page(payment)).mockResolvedValueOnce(Response.json({...payment,id:"pay_other"}));
  const list=await listPaymentsForOrder(owned.value[0]);
  if(list.kind!=="known") throw Error();
  expect(()=>fetchPayment({...list.value.items[0]})).toThrow("Unbound");
  expect(await fetchPayment(list.value.items[0])).toMatchObject({kind:"unknown",reason:"LINK_MISMATCH"});
});

it.each(["401","429","malformed","timeout","account"])("shows safe staff diagnostics for %s",async fault=>{
  const {transport}=gateway();
  if(fault==="timeout") transport.mockRejectedValue(new DOMException("private","TimeoutError"));
  else transport.mockResolvedValueOnce(fault==="account"?page({...payment,account_id:"acc_other"}):
    new Response("private",{status:fault==="malformed"?200:Number(fault)}));
  const result=await decideCase({schoolId:a.schoolId,caseId:a.caseId,expectedVersion:1},learner);
  expect(result.state).toBe("HANDOFF");
  expect(result.decision.team).toBe("billing");
  const view=await activity(await login(2),a.caseId,100);
  expect(view.events.at(-1)?.reason).toMatch(fault==="account"?/match/:fault==="malformed"?/Invalid/:
    fault==="timeout"?/timed out/:new RegExp(fault));
  expect(view.receipt[0][1]).toContain("unconfirmed");
  expect(JSON.stringify(view)).not.toContain("private");
  expect(transport).toHaveBeenCalledTimes(fault==="timeout"?2:1);
});

it("hands off a previously ready fixture case when the gateway changes",async()=>{
  const {repair,fixtureControls}=await import("../../src/server/repair");
  const decision=await decideCase({schoolId:a.schoolId,caseId:a.caseId,expectedVersion:1},learner,{},fixtureControls);
  expect(decision.state).toBe("READY");
  const {transport}=gateway();
  expect(await repair({caseId:a.caseId,expectedVersion:decision.version})).toEqual({kind:"handoff"});
  expect((await counts()).grants).toBe(0);
  expect(transport).not.toHaveBeenCalled();
});

it("keeps a stricter billing hold when both opt-ins are on and the model invents citations",async()=>{
  const provider=await import("../../src/agents/provider");
  const {transport,mode,enabled}=gateway();
  mode.mockReturnValue({...enabled,MODEL_MODE:"openai",OPENAI_API_KEY:"unused"});
  const respond=vi.fn<ModelPort["respond"]>(async r=>{
    if(r.role==="investigator" && "diagnosis" in (r.simulation as object))
      return {...r.simulation as object,evidenceRefs:["E99"]};
    return r.simulation;
  });
  vi.spyOn(provider,"openAI").mockResolvedValue({mode:"openai",respond});
  transport.mockResolvedValueOnce(page(payment)).mockResolvedValueOnce(Response.json(payment));
  const result=await decideCase({schoolId:a.schoolId,caseId:a.caseId,expectedVersion:1},learner);
  expect(result.agents.review).toBe(true);
  expect(result.agents.audit.at(-1)).toMatchObject({mode:"fallback_simulation",issue:"MISMATCH"});
  expect(result.decision.team).toBe("billing");
  expect(JSON.stringify(respond.mock.calls.map(([r])=>r.input))).not.toMatch(/canary|pay_Test|order_Test|mock-key|mock-hook|acc_Test/);
  expect((await counts()).grants).toBe(0);
});
