import "server-only";
import {transport} from "./demo-faults";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { lock, save, type Scope } from "./cases";
import { getClock } from "./clock";
import { query, transaction } from "./db";
import { restored } from "./portal";
import { lessonPath } from "./lesson";
import type { Session } from "./sessions";

export const success = "Your SQL Basics access is back. We checked that Lesson 1 opens on your account. Open Lesson 1. If you still see a lock, reply here.";
export const progress = "Your access request is still open.";

export async function queueNotice(client: PoolClient, scope: Scope, learner: string, at: Date) {
  const keys = [scope.schoolId,scope.caseId];
  await client.query(`WITH message AS (
    INSERT INTO inbox_messages(school_id,case_id,learner_id,purpose,body,created_at)
    VALUES ($1,$2,$3,'repair',$4,$5) RETURNING school_id,id)
    INSERT INTO outbox(school_id,message_id,created_at) SELECT school_id,id,$5 FROM message`,
  [...keys,learner,progress,at]);
  await client.query("INSERT INTO tasks(school_id,case_id,kind,run_at) VALUES ($1,$2,'deliver_notice',$3)", [...keys,at]);
}

export async function deliver(client: PoolClient, scope: Scope, learner: string, at: Date) {
  if(await transport(client,scope.schoolId,learner)==="INBOX_DOWN") throw Error("Inbox unavailable");
  const sent = await client.query(`WITH message AS (
    UPDATE inbox_messages SET delivered_at=$4,receipt_ref=$5,body=$6 WHERE school_id=$1 AND case_id=$2
    AND learner_id=$3 AND purpose='repair' AND delivered_at IS NULL RETURNING school_id,id)
    UPDATE outbox o SET sent_at=$4 FROM message m WHERE o.school_id=m.school_id AND o.message_id=m.id
    AND o.sent_at IS NULL`, [scope.schoolId,scope.caseId,learner,at,randomUUID(),success]);
  if (sent.rowCount !== 1) throw Error("Notice unavailable");
}

// Only delivered messages are visible. The learner never supplies a case,
// destination, link or message body. A reply is bound to this exact receipt.
export async function inbox(session: Session, reply?: string) {
  if (session.role !== "learner") return [];
  const delivered = await transaction(async client => {
    const messages = await client.query(`SELECT c.id,c.ref,c.version,c.state,m.receipt_ref,m.body,m.delivered_at
      FROM cases c JOIN inbox_messages m ON m.school_id=c.school_id AND m.case_id=c.id AND m.learner_id=c.learner_id
      JOIN sessions s ON s.school_id=c.school_id AND s.account_id=c.learner_id
      WHERE c.school_id=$1 AND c.learner_id=$2 AND s.id=$3 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
      AND m.purpose='repair' AND m.delivered_at IS NOT NULL AND m.receipt_ref IS NOT NULL
      ORDER BY m.delivered_at DESC`, [session.schoolId,session.accountId,session.sessionId]);
    if (reply) {
      const match = messages.rows.find(m => m.receipt_ref === reply && m.state === "closed");
      if (!match) return [];
      const scope = { schoolId: session.schoolId, caseId: match.id, expectedVersion: match.version };
      const row = await lock(client,scope);
      await save(client,scope,row,{ type: "REOPENED" },getClock().now());
      return [];
    }
    return messages.rows.map(m => ({ caseId:m.id as string, caseRef: m.ref as string, receipt: m.receipt_ref as string,
      deliveredAt: m.delivered_at as Date,
      body: m.state === "closed" ? m.body as string : progress,
      link: m.state === "closed" ? lessonPath : null }));
  });
  for (const item of delivered) {
    if (item.link && !await restored(item.caseId)) {
      item.body="We couldn’t confirm current access. Reply to support if your lesson is locked.";
      item.link=null;
    }
  }
  return delivered;
}

// Status only. A handoff must not create an inbox delivery or repair receipt.
export async function handoffReferences(session: Session) {
  if (session.role !== "learner") return [];
  const result = await query<{ref:string}>(`SELECT c.ref FROM cases c JOIN sessions s
    ON s.school_id=c.school_id AND s.account_id=c.learner_id
    WHERE c.school_id=$1 AND c.learner_id=$2 AND s.id=$3 AND s.revoked_at IS NULL
      AND s.expires_at>clock_timestamp() AND NOT c.monitor_only AND c.state='handoff' ORDER BY c.updated_at DESC`,
  [session.schoolId,session.accountId,session.sessionId]);
  return result.rows.map(row=>row.ref);
}
