import {begin,measured,stateOutcome} from "@/server/telemetry";
import { interrupt } from "@langchain/langgraph";
import { investigationSteps } from "../server/agent-controller";
import { decideCase,lock,save } from "../server/cases";
import { getClock } from "../server/clock";
import { query,transaction } from "../server/db";
import type { Lease } from "../server/lease";
import { processRepairTask } from "../server/outbox";
import { fixtureControls,repair,subjectFor } from "../server/repair";
import type { Session } from "../server/sessions";
import { snapshot,type State } from "./state";

export async function validReview(l:Lease) {
  const result = await query(`SELECT a.id FROM approvals a JOIN proposals p
    ON p.school_id=a.school_id AND p.id=a.proposal_id JOIN accounts m
    ON m.school_id=a.school_id AND m.id=a.decided_by AND m.role='manager'
    JOIN cases c ON c.school_id=p.school_id AND c.id=p.case_id AND c.version=p.case_version
    WHERE p.school_id=$1 AND p.case_id=$2 AND a.id=$3 AND p.case_version=$4
      AND c.state='awaiting_approval' AND p.action='grant' AND a.status='approved'
      AND a.consumed_at IS NULL AND a.decided_at BETWEEN p.created_at AND $5 AND a.deadline_at>$5`,
  [l.schoolId,l.caseId,l.reviewRef,l.version,getClock().now()]);
  return result.rowCount===1;
}

// The interrupt is pure. Only the subsequent recheck can read a stored
// approval. A resume value is a wake-up signal, never authority.
export function review(s:State) {
  const end=begin("graph.review",s.caseId);
  try { interrupt({proposal:s.proposal}); }
  finally { end("paused"); }
  return {pendingTask:null};
}

export function nodes(l:Lease, afterCommit?:()=>void) {
  const {schoolId,caseId} = l;
  const scope = () => ({schoolId,caseId,expectedVersion:l.version});
  let subject:Session|null;
  let steps:ReturnType<typeof investigationSteps>;
  let prepared:Awaited<ReturnType<typeof steps.diagnose>>;
  const refresh = () => snapshot(l);
  async function handoff() {
    await transaction(async client => {
      const row = await lock(client,scope());
      await save(client,scope(),row,{type:"HANDOFF",reason:"RECHECK_REQUIRED"},getClock().now());
    });
    return refresh();
  }
  async function intake() {
    const {rows:[row]} = await query(`SELECT course_hint, (SELECT count(*)::int FROM case_events e
      WHERE e.school_id=c.school_id AND e.case_id=c.id AND e.kind='investigating') AS passes
      FROM cases c WHERE school_id=$1 AND id=$2`,[schoolId,caseId]);
    if (row.passes>=6) return handoff();
    subject = await subjectFor(caseId);
    steps = investigationSteps(subject,{caseId,courseHint:row.course_hint ?? undefined},fixtureControls.freshnessMs);
    return {intent:await steps.intake()};
  }
  async function policy() {
    await decideCase(scope(),subject,{},fixtureControls,prepared);
    return refresh();
  }
  async function propose(s:State) {
    if (!s.evidenceRevision) return handoff();
    await transaction(async client => {
      await lock(client,scope());
      const at = getClock().now();
      const proposal = await client.query(`INSERT INTO proposals(school_id,case_id,policy_version,action,
        created_at,evidence_revision,case_version) SELECT school_id,case_id,
        (details->'decision'->>'policyVersion')::int,'grant',$4,$5,$3 FROM case_events
        WHERE school_id=$1 AND case_id=$2 AND case_version=$3 AND kind='decided'
        ON CONFLICT DO NOTHING RETURNING id`,[schoolId,caseId,l.version,at,s.evidenceRevision]);
      if (proposal.rowCount) {
        await client.query(`INSERT INTO approvals(school_id,proposal_id,deadline_at)
          VALUES ($1,$2,$3)`,[schoolId,proposal.rows[0].id,new Date(+at+5*60_000)]);
        await client.query(`INSERT INTO case_events(school_id,case_id,kind,occurred_at)
          VALUES ($1,$2,'review_requested',$3)`,[schoolId,caseId,at]);
      }
    });
    return {...await refresh(),pendingTask:"review"};
  }
  async function execute() {
    const current = await refresh();
    if (current.status!=="ready" || current.operationId) return handoff();
    await repair({caseId,expectedVersion:l.version,
      proposalRef:current.reason==="APPROVED" ? current.proposal ?? undefined : undefined},afterCommit);
    return refresh();
  }
  async function processPhase() {
    await processRepairTask(undefined,caseId);
    return refresh();
  }
  const raw = {
    reconcile:refresh, intake, identify:()=>({identified:steps.identified()}),
    plan:async()=>({tools:await steps.plan()}), readTools:async()=>({evidenceRevision:await steps.collect()}),
    diagnose:async()=>{ prepared=await steps.diagnose(); return {diagnosis:prepared.agents.investigation?.output?.diagnosis ?? null}; },
    policy,propose,recheck:refresh,execute,verify:processPhase,notify:processPhase,finish:refresh,handoff,
  };
  function node<K extends keyof typeof raw>(key:K) {
    const run:(state:State)=>unknown=raw[key];
    return (state:State)=>measured("graph."+key as `graph.${K}`,caseId,async()=>{
      if(key==="propose") return measured("approval.pause",caseId,()=>propose(state),
        s=>s.status==="awaiting_approval"?"paused":"handoff");
      if(key==="verify" || key==="notify") return measured(key==="verify"?"verifier":"message",
        caseId,processPhase,stateOutcome);
      return run(state);
    },stateOutcome) as Promise<Awaited<ReturnType<typeof raw[K]>>>;
  }
  return {review,reconcile:node("reconcile"),intake:node("intake"),identify:node("identify"),
    plan:node("plan"),readTools:node("readTools"),diagnose:node("diagnose"),policy:node("policy"),
    propose:node("propose"),recheck:node("recheck"),execute:node("execute"),verify:node("verify"),
    notify:node("notify"),finish:node("finish"),handoff:node("handoff")};
}
