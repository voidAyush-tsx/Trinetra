import "server-only";
import { Command,END,START,StateGraph } from "@langchain/langgraph";
import type { Lease } from "../server/lease";
import { getClock } from "../server/clock";
import { query } from "../server/db";
import { checkpoint } from "./checkpoint";
import { nodes,validReview } from "./nodes";
import { afterPolicy,route } from "./routing";
import { schema,snapshot } from "./state";

export async function invokeWorkflow(lease:Lease, afterCommit?:()=>void) {
  const n = nodes(lease,afterCommit);
  const graph = new StateGraph(schema)
    .addNode("reconcile",n.reconcile).addNode("intake",n.intake).addNode("identify",n.identify)
    .addNode("plan",n.plan).addNode("readTools",n.readTools).addNode("diagnose",n.diagnose)
    .addNode("policy",n.policy).addNode("propose",n.propose).addNode("review",n.review)
    .addNode("recheck",n.recheck).addNode("execute",n.execute).addNode("verify",n.verify)
    .addNode("notify",n.notify).addNode("finish",n.finish).addNode("handoff",n.handoff)
    .addEdge(START,"reconcile").addConditionalEdges("reconcile",s=>
      s.status==="awaiting_approval" && lease.reviewRef ? "recheck" : route(s))
    .addConditionalEdges("intake",s=>s.status==="handoff"?"finish":"identify")
    .addEdge("identify","plan").addEdge("plan","readTools").addEdge("readTools","diagnose")
    .addEdge("diagnose","policy").addConditionalEdges("policy",afterPolicy)
    .addConditionalEdges("propose",s=>s.status==="handoff"?"finish":"review")
    .addEdge("review","recheck").addConditionalEdges("recheck",s=>s.status==="handoff"?"finish":"intake")
    .addEdge("execute","finish").addEdge("verify","finish").addEdge("notify","finish")
    .addEdge("handoff","finish").addEdge("finish",END)
    .compile({checkpointer:await checkpoint()});
  const config = {configurable:{thread_id:lease.thread},recursionLimit:24,durability:"sync" as const};
  const prior = await graph.getState(config);
  const current = await snapshot(lease);
  // Recover a crash between the domain commit and release of the run
  // without advancing a wait or expiring an interrupt prematurely.
  const keys = [lease.schoolId,lease.caseId,getClock().now()];
  if (current.status==="waiting_payment" && (await query(`SELECT 1 FROM tasks WHERE school_id=$1
      AND case_id=$2 AND kind='policy_recheck' AND completed_at IS NULL AND run_at>$3`,keys)).rowCount) return;
  if (current.status==="awaiting_approval" && prior.tasks.some(t=>t.interrupts.length>0) &&
      prior.values.version===current.version) {
    const approved = await validReview(lease);
    if (!approved && (await query(`SELECT 1 FROM approvals a JOIN proposals p
      ON p.school_id=a.school_id AND p.id=a.proposal_id WHERE p.school_id=$1 AND p.case_id=$2
      AND a.status='pending' AND a.deadline_at>$3 AND p.wall_deadline>clock_timestamp() AND p.case_version=$4`,[...keys,current.version])).rowCount) return;
    await graph.invoke(new Command({resume:approved ? lease.reviewRef : "expired"}),config);
  } else {
    // A crash may leave the graph behind the committed case. Always enter
    // through reconciliation, never replay a pending side effect blindly.
    await graph.invoke({...current,intent:null,identified:false,tools:[],diagnosis:null},config);
  }
}
