import "server-only";
import { intake, intakeContext } from "../agents/intake";
import { investigator, planInvestigation } from "../agents/investigator";
import { AgentRun, openAI, simulation } from "../agents/provider";
import { getConfig } from "./config";
import { query } from "./db";
import { readInvestigation } from "./investigate";
import {schoolFixture} from "./fixtures";
import { lessonOne } from "./lesson";
import type { Session } from "./sessions";

const requestLimit = 12;

export async function caseRun(caseId: string) {
  const config = getConfig();
  if (config.MODEL_MODE === "fixture") return new AgentRun(simulation);
  // Only the canonical synthetic learner can spend the explicit OpenAI opt-in.
  const pilot=schoolFixture("A");
  const eligible=await query(`SELECT 1 FROM cases c JOIN accounts a ON a.school_id=c.school_id AND a.id=c.learner_id
    WHERE c.school_id=$1 AND c.id=$2 AND c.learner_id=$3 AND NOT c.monitor_only
      AND a.role='learner' AND a.ref=$4`,[pilot.schoolId,caseId,pilot.primary.learnerId,pilot.primary.learner]);
  if(!eligible.rowCount) return new AgentRun({mode:"openai",disabled:true,async respond(){throw Error("Outside pilot");}});
  const port = await openAI(config.OPENAI_API_KEY!,config.LLM_MODEL).catch(() => ({
    mode: "openai" as const, async respond() { throw Error("Provider unavailable"); },
  }));
  return new AgentRun(port, async () => {
    const reserved = await query(`UPDATE cases SET model_requests=model_requests+1
      WHERE school_id=$1 AND id=$2 AND model_requests<$3 AND learner_id=$4 AND NOT monitor_only`, [lessonOne.schoolId,caseId,requestLimit,pilot.primary.learnerId]);
    return reserved.rowCount === 1;
  });
}

export async function startIntake(session: Session | null, input: Parameters<typeof readInvestigation>[1],
  freshnessMs: number) {
  const ticket = session?.role === "learner" && session.schoolId === lessonOne.schoolId ?
    (await query<{ report: string }>(`SELECT t.report FROM cases c
      JOIN case_triggers t ON t.school_id=c.school_id AND t.case_id=c.id AND t.learner_id=c.learner_id
      JOIN sessions s ON s.school_id=c.school_id AND s.account_id=c.learner_id
      WHERE c.school_id=$1 AND c.id=$2 AND c.learner_id=$3 AND s.id=$4 AND c.closed_at IS NULL
        AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
      ORDER BY t.received_at,t.id LIMIT 1`, [session.schoolId,input.caseId,session.accountId,session.sessionId])).rows[0] : null;
  // Anonymous requests never spend a case's provider budget.
  const run = ticket ? await caseRun(input.caseId) : new AgentRun(simulation);
  const first = await intake(run,intakeContext(ticket?.report ?? "",!!ticket,["C1"]));
  return { run, first, ticket, session, input, freshnessMs };
}

// This object lives only for one invocation. Checkpoints never receive the
// ticket, a session, a bound provider record, or an adapter callback.
export function investigationSteps(...args: Parameters<typeof startIntake>) {
  let context: Awaited<ReturnType<typeof startIntake>>;
  let tools: Awaited<ReturnType<typeof planInvestigation>>;
  let read: Awaited<ReturnType<typeof readInvestigation>>;
  return {
    async intake() {
      context = await startIntake(...args);
      return context.first.output.intent;
    },
    identified() { return !!context.ticket; },
    async plan() {
      tools = context.ticket ? await planInvestigation(context.run) : [];
      return tools;
    },
    async collect() {
      const { ticket, session, input, freshnessMs } = context;
      if (ticket && tools.length !== 6) throw Error("Incomplete investigation");
      read = ticket ? await readInvestigation(session,input,freshnessMs) : {kind:"sign_in"};
      return read.kind === "collected" ? read.revision : null;
    },
    async diagnose() {
      const { run,first,ticket } = context;
      const { output } = await investigator(run,tools,read);
      const selection = ticket && read.kind === "select_order" ? await intake(run,
        intakeContext(ticket.report,true,["C1"],true)) : first;
      return { read, agents: { paymentMode:getConfig().PAYMENTS_MODE, intake:selection, investigation:ticket ? { tools,output } : null,
        audit:run.audit, review:run.review || selection.output.next !== "INVESTIGATE" } };
    },
  };
}

export async function investigateTicket(...args: Parameters<typeof startIntake>) {
  const steps = investigationSteps(...args);
  await steps.intake();
  await steps.plan();
  await steps.collect();
  return steps.diagnose();
}
