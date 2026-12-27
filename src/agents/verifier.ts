import type { AgentRun } from "./provider";
import { completePlan, registry, sameSet } from "./registry";
import { verificationAssessment, verificationPlan, type Check, type Verification } from "./schemas";

export type Proof = {
  currentPayment: boolean; exactEnrolment: boolean; paidLesson: boolean; noticeReceipt?: boolean;
  repair: boolean; retryAvailable: boolean; explanation?: "SIGN_IN" | "RELEASE_INFO";
};

export async function verifier(run: AgentRun, delivery: boolean, collect: (tools: Check[]) => Promise<Proof>) {
  const mandatory = registry.verifier.tools.filter(t => delivery || t !== "noticeReceipt");
  const plan = await run.ask("verifier","PLAN",{ mode:"PLAN", delivery },verificationPlan,
    { tools: mandatory }, p => p.tools.every(t => mandatory.includes(t)) && new Set(p.tools).size === p.tools.length);
  const tools = completePlan(plan.tools,mandatory);
  const proof = await collect(tools);
  const evidence = mandatory.map((check,i) => ({ ref: "E"+(i+1), check, passed: proof[check] === true }));
  const failedChecks = evidence.filter(e => !e.passed).map(e => e.check);
  const refs = evidence.map(e => e.ref);
  const failedDelivery = failedChecks.length === 1 && failedChecks[0] === "noticeReceipt";
  let expected: Verification;
  if (proof.currentPayment && !proof.repair && proof.explanation &&
      (proof.explanation === "RELEASE_INFO" || (proof.exactEnrolment && proof.paidLesson))) {
    expected = { outcome:"EXPLAIN", template:proof.explanation, handoff:null, evidenceRefs:refs, failedChecks };
  } else if (proof.repair && !failedChecks.length) {
    expected = { outcome:delivery ? "VERIFIED" : "READY_TO_NOTIFY", template:"RESTORED", handoff:null,
      evidenceRefs:refs, failedChecks };
  } else if (proof.currentPayment && proof.repair && proof.retryAvailable && (!delivery || failedDelivery)) {
    expected = { outcome:"WAIT", template:"PENDING", handoff:null, evidenceRefs:refs, failedChecks };
  } else {
    expected = { outcome:"ESCALATE", template:"STAFF_REVIEW", evidenceRefs:refs, failedChecks,
      handoff: !proof.currentPayment ? "Ask billing to review payment eligibility." :
        failedDelivery ? "Check inbox delivery." : "Check lesson permissions for the assigned cohort." };
  }
  const input = { mode:"ASSESS", delivery, evidence, repair:proof.repair,
    retryAvailable:proof.retryAvailable, explanation:proof.explanation ?? null };
  const output = await run.ask("verifier","ASSESS",input,verificationAssessment,expected,
    a => a.outcome === expected.outcome && a.template === expected.template && a.handoff === expected.handoff &&
      sameSet(a.evidenceRefs,refs) && sameSet(a.failedChecks,failedChecks));
  return { tools, output };
}
