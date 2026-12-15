import "server-only";

import { after } from "next/server";
import { getEmailConfig } from "@/lib/email/config";
import { sendResendEmail } from "@/lib/email/resend";
import { buildOrderEmail, type EmailKind } from "@/lib/email/templates";
import type { OrderDetail } from "@/lib/orders/labels";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

type ClaimedEmail = {
  id: string;
  kind: EmailKind;
  recipient: string;
  attempts: number;
  is_test: boolean;
  order: OrderDetail;
};

/**
 * Queues order emails (deduplicated per order + kind in the database) and
 * schedules sending after the response. Never throws: email problems must not
 * undo a payment, cancellation or shipping update.
 */
export async function queueOrderEmails(orderNumber: string, kinds: EmailKind[]) {
  if (kinds.length === 0) return;
  try {
    const admin = getSupabaseAdminClient();
    const { adminRecipient } = getEmailConfig();
    const ids: string[] = [];
    for (const kind of kinds) {
      const { data, error } = await admin.rpc("enqueue_order_email", {
        p_order_number: orderNumber,
        p_kind: kind,
        p_admin_recipient: adminRecipient,
      });
      if (!error && typeof data === "string") ids.push(data);
    }
    if (ids.length === 0) return;
    const send = () => processEmailOutbox(ids).then(() => undefined, () => undefined);
    try {
      after(send);
    } catch {
      void send();
    }
  } catch {
    // Left for the maintenance job if it was queued; otherwise ignored.
  }
}

/** Sends claimed messages. Test-order customer emails go only to allowlisted addresses. */
export async function processEmailOutbox(ids?: string[]) {
  const config = getEmailConfig();
  const result = { sent: 0, failed: 0, suppressed: 0, skipped: false };
  if (!config.apiKey) {
    result.skipped = true; // Messages stay pending until a key is configured (3-day limit).
    return result;
  }

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.rpc("claim_email_outbox", {
    p_limit: 20,
    p_ids: ids && ids.length > 0 ? ids : null,
  });
  if (error || !Array.isArray(data)) return result;

  for (const message of data as ClaimedEmail[]) {
    const complete = (status: "sent" | "failed" | "suppressed", providerId: string | null, note: string | null) =>
      admin.rpc("complete_email_outbox", {
        p_id: message.id,
        p_status: status,
        p_provider_message_id: providerId,
        p_error: note,
      });

    if (
      message.is_test &&
      message.kind !== "order_paid_admin" &&
      !config.testRecipients.includes(message.recipient.toLowerCase())
    ) {
      await complete("suppressed", null, "test order: customer email blocked");
      result.suppressed += 1;
      continue;
    }

    try {
      const email = buildOrderEmail(message.kind, message.order, message.is_test);
      const providerId = await sendResendEmail({
        apiKey: config.apiKey,
        from: config.from,
        to: message.recipient,
        subject: email.subject,
        html: email.html,
        text: email.text,
        idempotencyKey: `pi-order-email-${message.id}`,
      });
      await complete("sent", providerId, null);
      result.sent += 1;
    } catch (sendError) {
      await complete("failed", null, sendError instanceof Error ? sendError.message : "send failed");
      result.failed += 1;
    }
  }
  return result;
}
