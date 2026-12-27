import type { AgentRun } from "./provider";
import { completePlan, registry, sameSet } from "./registry";
import { investigationAssessment, investigationPlan, type Assessment, type Source } from "./schemas";
import type { readInvestigation } from "../server/investigate";

type Read = Awaited<ReturnType<typeof readInvestigation>>;
type Collected = Extract<Read,{ kind: "collected" }>;

export function investigationContext({ facts, value, line }: Collected) {
  const known = (fact: { kind: string }) => fact.kind === "known";
  const payment = value.capture;
  const records = {
    order: { owned: true, single: line.lineCount === 1 },
    payments: !known(facts.payments) || facts.details.some(d => !known(d)) ? null : {
      captures: value.captures, captured: payment?.captured ?? false, status: payment?.status ?? null,
      fullMatch: !!payment && payment.amount === line.amount && payment.currency === line.currency,
      refund: payment ? payment.amountRefunded > 0 || payment.refundPending : null,
      dispute: payment?.disputed ?? null, accountMismatch: value.reason === "ACCOUNT_MISMATCH",
    },
    risk: value.risk, enrolment: value.enrolment,
    lessonRules: value.rules && { published: value.rules.published, preview: value.rules.preview,
      blocked: value.rules.blocked, prerequisite: value.rules.prerequisite, future: value.reason === "RELEASE_LATER" },
    jobHistory: value.jobs && { total: value.jobs.total, correlatedFailures: value.jobs.correlatedFailures },
  };
  return registry.investigator.tools.map((source,i) => ({ ref: "E"+(i+1), source, value: records[source] }));
}

export async function planInvestigation(run: AgentRun) {
  const mandatory = registry.investigator.tools;
  const plan = await run.ask("investigator","PLAN",{ mode:"PLAN",courseAlias:"C1" },investigationPlan,
    { tools: [...mandatory] }, p => new Set(p.tools).size === p.tools.length);
  return completePlan(plan.tools,mandatory);
}

export async function investigator(run: AgentRun, tools: Source[], read: Read) {
  const mandatory = registry.investigator.tools;
  if (read.kind !== "collected") return { read, tools, output: null };
  const evidence = investigationContext(read);
  const diagnosis = read.value.reason;
  const unknowns = evidence.filter(e => e.value === null).map(e => e.source);
  // Each E alias is local to this exact snapshot. Require all material
  // sources for the diagnosis, including any source reported as unknown.
  const support: Record<Assessment["diagnosis"],readonly Source[]> = {
    JOB_FAILED: mandatory, UNKNOWN_CAUSE: mandatory,
    ACCOUNT_MISMATCH: ["order","payments"], PAYMENT_PENDING: ["order","payments","risk"],
    FINANCIAL_HOLD: ["order","payments","risk"], ALREADY_ACTIVE: ["order","enrolment","lessonRules"],
    RELEASE_LATER: ["order","lessonRules"], MISSING_DATA: unknowns.length ? unknowns : ["order","payments"],
  };
  const cited = evidence.filter(e => support[diagnosis].includes(e.source) || unknowns.includes(e.source));
  const expected: Assessment = { diagnosis, unknowns, evidenceRefs: cited.map(e => e.ref),
    suggestedNext: diagnosis === "PAYMENT_PENDING" ? "WAIT" :
      ["JOB_FAILED","ALREADY_ACTIVE","RELEASE_LATER"].includes(diagnosis) ? "POLICY" : "HUMAN" };
  const output = await run.ask("investigator","ASSESS",{ mode:"ASSESS", evidence },investigationAssessment,
    expected, answer => answer.diagnosis === diagnosis && answer.suggestedNext === expected.suggestedNext &&
      sameSet(answer.unknowns,unknowns) && sameSet(answer.evidenceRefs,expected.evidenceRefs));
  return { read, tools, output };
}
