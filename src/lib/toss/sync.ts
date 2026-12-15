import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertValidTossPayment, type TossPayment } from "@/lib/toss/server";

export async function syncPayment(payment: TossPayment) {
  assertValidTossPayment(payment);
  // v2 is deliberately required: never fall back to the stale-state-unsafe v1 RPC.
  const { data, error } = await getSupabaseAdminClient().rpc("sync_toss_payment_v2", {
    p_order_number: payment.orderId,
    p_payment_key: payment.paymentKey,
    p_amount: payment.totalAmount,
    p_toss_status: payment.status,
    p_method: payment.method,
    p_approved_at: payment.approvedAt,
    p_receipt_url: payment.receipt?.url ?? null,
  });
  if (error || typeof data !== "string") throw new Error("Payment synchronization failed.");
  return data;
}
