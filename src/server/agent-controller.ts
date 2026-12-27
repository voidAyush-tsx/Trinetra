import "server-only";
import { intake, intakeContext } from "../agents/intake";
import { investigator } from "../agents/investigator";
import { AgentRun, openAI, simulation } from "../agents/provider";
import { getConfig } from "./config";
import { query } from "./db";
import { readInvestigation } from "./investigate";
import { lessonOne } from "./lesson";
import type { Session } from "./sessions";

const requestLimit = 12;

export async function caseRun(caseId: string) {
  const config = getConfig();
  if (config.MODEL_MODE === "fixture") return new AgentRun(simulation);
  const port = await openAI(config.OPENAI_API_KEY!,config.LLM_MODEL).catch(() => ({
    mode: "openai" as const, async respond() { throw Error("Provider unavailable"); },
  }));
  return new AgentRun(port, async () => {
    const reserved = await query(`UPDATE cases SET model_requests=model_requests+1
      WHERE school_id=$1 AND id=$2 AND model_requests<$3`, [lessonOne.schoolId,caseId,requestLimit]);
    return reserved.rowCount === 1;
  });
}

export async function investigateTicket(session: Session | null, input: Parameters<typeof readInvestigation>[1],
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
  if (!ticket) return { read: { kind:"sign_in" as const },
    agents: { intake:first, investigation:null, audit:run.audit, review:false } };
  const { read,tools,output } = await investigator(run, tools => {
    // One bounded batch owns these reads. No caller-selected IDs or arguments
    // are forwarded from the plan, including when it proposes a subset.
    if (tools.length !== 6) throw Error("Incomplete investigation");
    return readInvestigation(session,input,freshnessMs);
  });
  const selection = read.kind === "select_order" ? await intake(run,
    intakeContext(ticket.report,true,["C1"],true)) : first;
  return { read, agents: { intake:selection, investigation:{ tools,output }, audit:run.audit,
    review:run.review || selection.output.next !== "INVESTIGATE" } };
}
