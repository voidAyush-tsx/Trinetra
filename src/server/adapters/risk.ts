import "server-only";
import {getConfig} from "../config";
import { riskFact, type Line } from "../../domain/evidence";
import { assertBound } from "./school";
import { checked, lookup, now, safeRef } from "./shared";

export function readRisk(line: Line) {
  assertBound(line);
  if(getConfig().PAYMENTS_MODE==="razorpay_test") return Promise.resolve(riskFact.parse({
    kind:"unknown",source:"risk",reason:"RISK_UNAVAILABLE",checkedAt:now(),
  }));
  return lookup(riskFact, "risk", async () => {
    const { rows } = await checked(client => client.query(`
      SELECT o.cancelled_at IS NOT NULL AS cancelled,
             EXISTS (SELECT 1 FROM payments p WHERE p.school_id=o.school_id AND p.order_id=o.id
                     AND NOT p.captured AND (p.amount_refunded IS DISTINCT FROM 0
                       OR p.refund_pending IS NOT FALSE OR p.disputed IS NOT FALSE))
             OR EXISTS (SELECT 1 FROM risk_flags f WHERE f.school_id=o.school_id AND f.order_id=o.id
                     AND f.flagged_at <= $4 AND (f.cleared_at IS NULL OR f.cleared_at > $4)) AS flagged
      FROM orders o WHERE o.school_id=$1 AND o.id=$2 AND o.learner_id=$3`,
    [line.schoolId, line.orderId, line.learnerId, now()]));
    return { value: rows[0], ref: safeRef("order", line.orderRef) };
  });
}
