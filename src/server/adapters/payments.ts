import "server-only";
import {binding,razorpay} from "./razorpay";
import { attemptsFact, paymentFact, type Attempt, type Line } from "../../domain/evidence";
import { getConfig } from "../config";
import { assertBound } from "./school";
import { checked, Incomplete, lookup, safeRef } from "./shared";

// The gateway boundary returns untrusted data. Its caller validates and binds
// the complete page before allowing any detail fetch.
interface PaymentProvider {
  account: string;
  mode: "fixture" | "razorpay_test";
  list(order: Line): Promise<unknown>;
  fetch(order: Line, payment: Attempt): Promise<unknown>;
}

const columns = `id, order_id AS "orderId", provider_account AS account, provider_mode AS mode,
  provider_payment_ref AS "paymentRef", provider_order_ref AS "orderRef", amount_paise AS amount,
  currency, status, captured, captured_at AS "capturedAt"`;

const fixture: PaymentProvider = {
  account: "fixture-gateway",
  mode: "fixture",
  async list(order) {
    const { rows } = await checked(client => client.query(`
      SELECT ${columns} FROM payments WHERE school_id=$1 AND order_id=$2 ORDER BY id LIMIT 11`,
    [order.schoolId, order.orderId]));
    if (rows.length > 10) throw new Incomplete();
    return { complete: true, items: rows.map(row => ({ ...row, capturedAt: row.capturedAt?.toISOString() ?? null })) };
  },
  async fetch(order, payment) {
    const { rows } = await checked(client => client.query(`
      SELECT ${columns}, amount_refunded AS "amountRefunded", refund_pending AS "refundPending", disputed
      FROM payments WHERE school_id=$1 AND order_id=$2 AND id=$3 AND provider_payment_ref=$4`,
    [order.schoolId, order.orderId, payment.id, payment.paymentRef]));
    if (rows.length !== 1) throw new Incomplete();
    return { ...rows[0], capturedAt: rows[0].capturedAt?.toISOString() ?? null };
  },
};

function provider(): PaymentProvider {
  if (getConfig().PAYMENTS_MODE === "razorpay_test") return razorpay;
  return fixture;
}

const boundPayments = new WeakMap<Attempt, Line>();

export async function listPaymentsForOrder(order: Line) {
  assertBound(order);
  const page = await lookup(attemptsFact, "payments", async () => ({
    value: await provider().list(order), ref: safeRef("order", order.orderRef),
  }));
  if (page.kind === "known") {
    for (const item of page.value.items) boundPayments.set(Object.freeze(item), order);
  }
  return page;
}

export function fetchPayment(payment: Attempt) {
  const order = boundPayments.get(payment);
  if (!order) throw new Error("Unbound payment");
  return lookup(paymentFact, "payment", async () => ({
    value: await provider().fetch(order, payment), ref: safeRef("pay", payment.paymentRef),
  }));
}

export function matchesAccount(item: Attempt, order: Line) {
  const expected = provider();
  return item.account === expected.account && item.mode === expected.mode &&
    item.orderId === order.orderId && item.orderRef === (expected.mode==="fixture"?order.orderRef:binding().orderRef);
}
