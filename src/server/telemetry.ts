import "server-only";
import {createHash} from "node:crypto";
import {SpanStatusCode} from "@opentelemetry/api";
import {BasicTracerProvider,type SpanProcessor} from "@opentelemetry/sdk-trace-base";

const operations=["http","health","ready","task","monitor","heartbeat","drain","migration","approval.pause",
  "grant","verifier","message","duplicate","recovery","graph.reconcile","graph.intake","graph.identify",
  "graph.plan","graph.readTools","graph.diagnose","graph.policy","graph.propose","graph.review",
  "graph.recheck","graph.execute","graph.verify","graph.notify","graph.finish","graph.handoff"] as const;
type Operation=typeof operations[number];
const outcomes=["ok","error","paused","unavailable","refused","handoff","verifying","closed","notice_pending",
  "waiting_payment","outcome_unknown","ready","awaiting_approval","committed","pre_existing","reinvestigate",
  "explained","needs_identity","idle","stopped","denied","retry"] as const;
type Outcome=typeof outcomes[number];

// Private provider. Never export framework spans, resource attributes, exception
// objects, URLs, headers or arbitrary event details to the logging sink.
const stdout:SpanProcessor={
  onStart(){},async forceFlush(){},async shutdown(){},
  onEnd(span) {
    if(!operations.some(name=>name===span.name)) return;
    const {mode,outcome,ref,count}=span.attributes;
    if(!outcomes.some(value=>value===outcome)) return;
    console.log(JSON.stringify({
      severity:span.status.code===SpanStatusCode.ERROR?"ERROR":"INFO",
      event:span.name,mode:mode==="fixture"?"fixture":"provider",outcome,
      ...(typeof ref==="string" && /^[a-f0-9]{16}$/.test(ref)?{caseRef:ref}:{}),
      ...(Number.isSafeInteger(count)?{count}:{}),
      ...(span.status.code===SpanStatusCode.ERROR?{code:"CHECK_FAILED"}:{}),
      durationMs:Math.round(span.duration[0]*1000+span.duration[1]/1e6),
    }));
  },
};
const tracer=new BasicTracerProvider({spanProcessors:[stdout]}).getTracer("trinetra");
export function begin(event:Operation,id?:string,count=1) {
  if(process.env.APP_ENV!=="staging" && process.env.TRINETRA_TELEMETRY!=="true") return ()=>{};
  const span=tracer.startSpan(event);
  const provider=process.env.MODEL_MODE==="openai" || process.env.PAYMENTS_MODE==="razorpay_test";
  span.setAttributes({mode:provider?"provider":"fixture",count});
  if(id) span.setAttribute("ref",createHash("sha256").update(id).digest("hex").slice(0,16));
  return (outcome:Outcome="ok")=>{
    span.setAttribute("outcome",outcome);
    if(["error","unavailable","outcome_unknown"].includes(outcome)) span.setStatus({code:SpanStatusCode.ERROR});
    span.end();
  };
}

export async function measured<T>(event:Operation,id:string|undefined,work:()=>Promise<T>|T,
  result:(value:T)=>Outcome=()=>"ok"):Promise<T> {
  const end=begin(event,id);
  try {
    const value=await work();
    end(result(value));
    return value;
  } catch(error) {
    end("error");
    throw error;
  }
}

export function stateOutcome(value:unknown):Outcome {
  if(value && typeof value==="object" && "status" in value) {
    return outcomes.find(o=>o===value.status)??"ok";
  }
  return "ok";
}
