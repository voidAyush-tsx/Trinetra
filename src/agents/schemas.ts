import { z } from "zod";
import { reason } from "../domain/evidence";

export const source = z.enum(["order","payments","risk","enrolment","lessonRules","jobHistory"]);
export const check = z.enum(["currentPayment","exactEnrolment","paidLesson","noticeReceipt"]);
const refs = z.array(z.string().regex(/^E[1-9][0-9]{0,2}$/)).min(1).max(6);
export const intakeOutput = z.strictObject({
  intent: z.enum(["MISSING_ACCESS","SIGN_IN","OTHER"]),
  courseAlias: z.string().regex(/^C[1-9][0-9]?$/).nullable(),
  missing: z.array(z.enum(["SESSION","COURSE","ORDER_SELECTION"])).max(3),
  next: z.enum(["INVESTIGATE","CLARIFY","HUMAN"]),
});
export const investigationPlan = z.strictObject({ tools: z.array(source).max(6) });
export const investigationAssessment = z.strictObject({
  diagnosis: reason, evidenceRefs: refs, unknowns: z.array(source).max(6),
  suggestedNext: z.enum(["POLICY","CLARIFY","WAIT","HUMAN"]),
});
export const verificationPlan = z.strictObject({ tools: z.array(check).max(4) });
export const verificationAssessment = z.strictObject({
  outcome: z.enum(["READY_TO_NOTIFY","VERIFIED","WAIT","ESCALATE","EXPLAIN"]),
  failedChecks: z.array(check).max(4), evidenceRefs: refs,
  template: z.enum(["RESTORED","PENDING","RELEASE_INFO","SIGN_IN","STAFF_REVIEW"]),
  handoff: z.enum(["Check lesson permissions for the assigned cohort.","Ask billing to review payment eligibility.",
    "Check inbox delivery."]).nullable(),
});
export type Intake = z.infer<typeof intakeOutput>;
export type Assessment = z.infer<typeof investigationAssessment>;
export type Verification = z.infer<typeof verificationAssessment>;
export type Source = z.infer<typeof source>;
export type Check = z.infer<typeof check>;
