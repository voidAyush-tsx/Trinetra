import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient } from "pg";

export type Lease = {
  id:string; schoolId:string; caseId:string; token:string; thread:string;
  version:number; attempts:number; reviewRef:string|null;
};
export const activeLease = new AsyncLocalStorage<Lease>();

export function checkVersion(scope:{schoolId:string; caseId:string; expectedVersion:number}) {
  const l = activeLease.getStore();
  if (l && (scope.schoolId !== l.schoolId || scope.caseId !== l.caseId || scope.expectedVersion !== l.version))
    throw Error("Stale workflow version");
}

export function advanced(version:number) {
  const lease = activeLease.getStore();
  if (lease) lease.version = version;
}

// Also fence transactions without a case transition (e.g. retry scheduling).
// Physical leases use DB wall time so a dead process can be reclaimed even
// with the synthetic clock frozen. Domain deadlines always use getClock().
export async function fenceCommit(client:PoolClient) {
  const l = activeLease.getStore();
  if (!l) return;
  if ((await client.query("SHOW transaction_read_only")).rows[0].transaction_read_only === "on") return;
  const ok = await client.query(`SELECT 1 FROM tasks t JOIN cases c ON c.school_id=t.school_id AND c.id=t.case_id
    WHERE t.school_id=$1 AND t.id=$2 AND t.case_id=$3 AND t.lease_owner=$4 AND c.version=$5
    AND t.completed_at IS NULL AND t.lease_expires_at>clock_timestamp() FOR UPDATE OF t`,
  [l.schoolId,l.id,l.caseId,l.token,l.version]);
  if (!ok.rowCount) throw Error("Workflow lease lost");
}
