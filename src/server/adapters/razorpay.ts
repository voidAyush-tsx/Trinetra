import "server-only";
import {setTimeout as wait} from "node:timers/promises";
import {z} from "zod";
import {attempt,type Attempt,type Line} from "../../domain/evidence";
import {getConfig} from "../config";
import {schoolFixture} from "../fixtures";
import {assertBound} from "./school";
import {fingerprint,SourceError} from "./shared";

const pilot=schoolFixture("A");
const entity=z.object({
  entity:z.literal("payment"),id:z.string().regex(/^pay_[a-zA-Z0-9]{1,80}$/),
  order_id:z.string(),account_id:z.string().optional(),amount:z.int().positive(),
  currency:attempt.shape.currency,status:attempt.shape.status,captured:z.boolean(),
  amount_refunded:z.int().nonnegative(),
});
const collection=z.object({entity:z.literal("collection"),count:z.int().nonnegative(),
  items:z.array(entity).max(10)});

export function binding() {
  const env=getConfig();
  if(env.PAYMENTS_MODE!=="razorpay_test") throw new SourceError("UNAVAILABLE");
  return {school:pilot.schoolId,order:pilot.primary.orderId,line:pilot.primary.lineId,
    account:env.RAZORPAY_ACCOUNT_ID!,orderRef:env.RAZORPAY_TEST_ORDER_ID!,paymentRef:env.RAZORPAY_TEST_PAYMENT_ID!};
}

// No caller-controlled URL, method, redirect, query, payment ID or credentials.
async function read(target:"order"|"payment") {
  const b=binding(), env=getConfig();
  const path=target==="order"?"orders/"+encodeURIComponent(b.orderRef)+"/payments":
    "payments/"+encodeURIComponent(b.paymentRef);
  const authorization="Basic "+Buffer.from(env.RAZORPAY_KEY_ID+":"+env.RAZORPAY_KEY_SECRET).toString("base64");
  for(let n=0;n<2;n++) {
    const signal=AbortSignal.timeout(750);
    try {
      const response=await fetch("https://api.razorpay.com/v1/"+path,{
        method:"GET",headers:{Authorization:authorization,Accept:"application/json"},
        redirect:"error",cache:"no-store",signal,
      });
      if(!response.ok) {
        await response.body?.cancel();
        if(response.status===401 || response.status===403) throw new SourceError("UNAUTHORIZED");
        if(response.status===429) throw new SourceError("RATE_LIMIT");
        throw new SourceError([502,503,504].includes(response.status)?"UNAVAILABLE":"INVALID");
      }
      return await response.json();
    } catch(error) {
      const issue=error instanceof SourceError?error:new SourceError(
        error instanceof SyntaxError?"INVALID":signal.aborted || (error instanceof Error &&
          ["AbortError","TimeoutError"].includes(error.name))?"TIMEOUT":"UNAVAILABLE");
      if(n || !["TIMEOUT","UNAVAILABLE"].includes(issue.reason)) throw issue;
      await wait(50);
    }
  }
  throw new SourceError("UNAVAILABLE");
}

function scoped(line:Line) {
  assertBound(line);
  const b=binding();
  if(line.schoolId!==b.school || line.orderId!==b.order || line.lineId!==b.line ||
    line.learnerId!==pilot.primary.learnerId || line.courseId!==pilot.courseId || line.lineCount!==1)
    throw new SourceError("LINK_MISMATCH");
  return b;
}

function normalize(p:z.infer<typeof entity>,line:Line) {
  const b=scoped(line);
  if(p.order_id!==b.orderRef || (p.account_id!==undefined && p.account_id!==b.account) ||
    p.amount!==line.amount || p.currency!==line.currency || p.amount_refunded>p.amount)
    throw new SourceError("LINK_MISMATCH");
  // Local correlation ID, never the fixture payment. created_at is not capture time.
  const h=fingerprint([b.school,b.account,p.id]);
  const id=[h.slice(0,8),h.slice(8,12),"8"+h.slice(13,16),"a"+h.slice(17,20),h.slice(20,32)].join("-");
  return attempt.parse({id,orderId:b.order,account:b.account,mode:"razorpay_test",paymentRef:p.id,
    orderRef:b.orderRef,amount:p.amount,currency:p.currency,status:p.status,captured:p.captured,capturedAt:null});
}

export const razorpay={
  get account(){return binding().account;},
  mode:"razorpay_test" as const,
  async list(line:Line) {
    const b=scoped(line);
    const page=collection.parse(await read("order"));
    if(page.count!==page.items.length) throw new SourceError("INCOMPLETE");
    const items=page.items.map(p=>normalize(p,line));
    if(items.filter(p=>p.paymentRef===b.paymentRef).length!==1 ||
      items.some(p=>p.paymentRef!==b.paymentRef && p.status!=="failed")) throw new SourceError("LINK_MISMATCH");
    return {complete:true,items};
  },
  async fetch(line:Line,payment:Attempt) {
    const b=scoped(line);
    if(payment.paymentRef!==b.paymentRef || payment.orderId!==b.order || payment.account!==b.account ||
      payment.mode!=="razorpay_test") throw new SourceError("LINK_MISMATCH");
    const p=entity.parse(await read("payment"));
    const detail=normalize(p,line);
    if(attempt.keyof().options.some(k=>payment[k]!==detail[k])) throw new SourceError("LINK_MISMATCH");
    return {...detail,amountRefunded:p.amount_refunded,refundPending:null,disputed:null};
  },
};
