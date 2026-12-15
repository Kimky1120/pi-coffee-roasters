import "server-only";

import { getPaymentBackendConfig } from "@/lib/checkout/config";
import { processEmailOutbox } from "@/lib/email/outbox";
import { executeCancellation, type CancellationTarget } from "@/lib/orders/cancel";
import { syncPaymentAndNotify } from "@/lib/orders/notify";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertValidTossPayment, getTossPayment } from "@/lib/toss/server";

// Orders without any payment attempt are only marked expired after 2 hours
// (Toss: 30-minute payment window, 10 minutes to approve after auth).
const EXPIRE_AFTER_MINUTES = 120;

// Guest lookup / cancel rate-limit records: kept 24 hours (limits use a
// 15-minute window). With an hourly scheduler a record lives at most ~25 hours.
export const LOOKUP_ATTEMPT_RETENTION_MINUTES = 24 * 60;

/**
 * 0) delete guest lookup rate-limit records older than 24 hours
 * 1) mark never-attempted orders as expired (no deletion)
 * 2) re-read stuck "confirming" payments from Toss and sync them (late approvals win)
 * 3) re-check pending cancellations (same Idempotency-Key)
 * 4) send due emails
 * 5) email send-log retention (30-day redaction, 1-year deletion)
 */
export async function runOrderMaintenance() {
  const admin = getSupabaseAdminClient();
  const summary = { lookupAttemptsPurged: 0, expired: 0, reconciled: 0, reconcileErrors: 0, cancellations: 0, emails: { sent: 0, failed: 0, suppressed: 0, skipped: false }, emailLogRedacted: 0, emailLogDeleted: 0 };

  const purged = await admin.rpc("purge_order_lookup_attempts", {
    p_older_than_minutes: LOOKUP_ATTEMPT_RETENTION_MINUTES,
  });
  if (!purged.error && typeof purged.data === "number") summary.lookupAttemptsPurged = purged.data;

  const expired = await admin.rpc("expire_stale_orders", { p_min_age_minutes: EXPIRE_AFTER_MINUTES });
  if (!expired.error && typeof expired.data === "number") summary.expired = expired.data;

  const targets = await admin.rpc("list_reconcile_targets", { p_limit: 20 });
  if (!targets.error && targets.data) {
    const { tossSecretKey } = getPaymentBackendConfig();
    const data = targets.data as {
      confirming: { order_number: string; payment_key: string }[];
      cancellations: CancellationTarget[];
    };
    for (const item of data.confirming) {
      try {
        const payment = await getTossPayment(tossSecretKey, item.payment_key);
        assertValidTossPayment(payment);
        if (payment.orderId !== item.order_number) throw new Error("mismatch");
        await syncPaymentAndNotify(payment);
        summary.reconciled += 1;
      } catch {
        summary.reconcileErrors += 1;
      }
    }
    for (const item of data.cancellations) {
      try {
        await executeCancellation(item);
        summary.cancellations += 1;
      } catch {
        summary.reconcileErrors += 1;
      }
    }
  }

  summary.emails = await processEmailOutbox();

  // Send-log retention (0010): addresses/errors removed 30 days after the
  // final state, minimal history deleted after 1 year. Runs after sending.
  const retention = await admin.rpc("purge_email_outbox");
  if (!retention.error && retention.data) {
    const data = retention.data as { redacted?: number; deleted?: number };
    summary.emailLogRedacted = data.redacted ?? 0;
    summary.emailLogDeleted = data.deleted ?? 0;
  }
  return summary;
}
