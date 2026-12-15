import "server-only";

import { queueOrderEmails } from "@/lib/email/outbox";
import type { TossPayment } from "@/lib/toss/server";
import { syncPayment } from "@/lib/toss/sync";

/**
 * Persists a Toss payment through sync_toss_payment_v2, then queues the
 * matching emails. Email queueing cannot fail the sync (queueOrderEmails
 * never throws); duplicates are removed by the outbox unique key.
 */
export async function syncPaymentAndNotify(payment: TossPayment) {
  const orderStatus = await syncPayment(payment);
  if (orderStatus === "paid") {
    await queueOrderEmails(payment.orderId, ["order_paid_customer", "order_paid_admin"]);
  } else if (orderStatus === "canceled") {
    await queueOrderEmails(payment.orderId, ["order_canceled"]);
  }
  return orderStatus;
}
