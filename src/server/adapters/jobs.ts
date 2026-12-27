import "server-only";
import {getConfig} from "../config";
import { jobsFact, type Line } from "../../domain/evidence";
import { assertBound } from "./school";
import { checked, lookup, now, safeRef } from "./shared";

export function readJobHistory(line: Line) {
  assertBound(line);
  return lookup(jobsFact, "jobs", async () => {
    const { rows } = await checked(client => client.query(`
      SELECT j.id, j.job_ref AS ref, j.status, j.observed_at AS "occurredAt",
             j.failure_code='enrolment_write_failed' AND j.failure_code IS NOT NULL AS failure,
             w.received_at AS "receivedAt", w.payment_id AS "paymentId", w.ack_http_status AS acknowledgement
      FROM job_history j
      JOIN webhook_events w ON w.school_id=j.school_id AND w.id=j.webhook_id
        AND w.order_id=j.order_id AND w.course_id=j.course_id AND w.job_ref=j.job_ref
      WHERE j.school_id=$1 AND j.order_line_id=$2 AND j.order_id=$3 AND j.course_id=$4
        AND j.observed_at <= $5 AND w.received_at <= $5 AND w.provider_mode=$6
      ORDER BY j.observed_at, j.id`, [line.schoolId, line.lineId, line.orderId, line.courseId, now(),getConfig().PAYMENTS_MODE]));
    const value = rows.map(row => ({ ...row, occurredAt: row.occurredAt.toISOString(),
      receivedAt: row.receivedAt.toISOString() }));
    return { value, ref: rows.length === 1 ? safeRef("job", rows[0].ref) : "job-history" };
  });
}
