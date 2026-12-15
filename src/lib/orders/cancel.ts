import "server-only";

import { getPaymentBackendConfig } from "@/lib/checkout/config";
import { syncPaymentAndNotify } from "@/lib/orders/notify";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  assertValidTossPayment,
  cancelTossPayment,
  getTossPayment,
  TossApiError,
  type TossPayment,
} from "@/lib/toss/server";

export type CancellationTarget = {
  cancellation_id: string;
  payment_key: string;
  amount: number;
  reason: string;
  order_number: string;
};

export type CancellationOutcome = {
  state: "completed" | "failed" | "pending";
  code: string | null;
};

// Toss 4xx codes that mean "this request was not executed, retry later",
// not "cancel refused".
const RETRYABLE_CODES = new Set(["IDEMPOTENT_REQUEST_PROCESSING", "FORBIDDEN_CONSECUTIVE_REQUEST"]);

async function finish(
  cancellationId: string,
  outcome: CancellationOutcome["state"],
  tossStatus: string | null,
  code: string | null,
  message: string | null,
) {
  await getSupabaseAdminClient().rpc("finish_cancellation", {
    p_cancellation_id: cancellationId,
    p_outcome: outcome,
    p_toss_status: tossStatus,
    p_error_code: code,
    p_error_message: message,
  });
  return { state: outcome, code } satisfies CancellationOutcome;
}

/**
 * Sends the full cancel with the cancellation id as Idempotency-Key, then
 * always re-reads the payment from Toss and decides only from that state.
 * Safe to call repeatedly for the same pending cancellation.
 */
export async function executeCancellation(target: CancellationTarget): Promise<CancellationOutcome> {
  const { tossSecretKey } = getPaymentBackendConfig();
  let tossError: TossApiError | null = null;
  let transportError = false;

  try {
    await cancelTossPayment({
      secretKey: tossSecretKey,
      paymentKey: target.payment_key,
      cancelReason: target.reason,
      idempotencyKey: target.cancellation_id,
    });
  } catch (error) {
    if (error instanceof TossApiError) tossError = error;
    else transportError = true;
  }

  let payment: TossPayment | null = null;
  try {
    payment = await getTossPayment(tossSecretKey, target.payment_key);
    assertValidTossPayment(payment);
    if (payment.orderId !== target.order_number || payment.totalAmount !== target.amount) {
      payment = null;
    }
  } catch {
    payment = null;
  }

  if (!payment) {
    return finish(
      target.cancellation_id,
      "pending",
      null,
      tossError?.code ?? (transportError ? "NETWORK_ERROR" : "VERIFY_FAILED"),
      tossError?.message ?? null,
    );
  }

  // Order/payment status only ever changes through the v2 sync rules.
  try {
    await syncPaymentAndNotify(payment);
  } catch {
    // The DB will be corrected by the next reconciliation run.
  }

  if (payment.status === "CANCELED") {
    return finish(target.cancellation_id, "completed", payment.status, null, null);
  }
  if (payment.status === "PARTIAL_CANCELED") {
    return finish(target.cancellation_id, "failed", payment.status, "UNEXPECTED_PARTIAL_CANCEL", "토스에서 부분취소 상태로 확인되어 직접 확인이 필요합니다.");
  }
  if (tossError && tossError.status < 500 && !RETRYABLE_CODES.has(tossError.code)) {
    return finish(target.cancellation_id, "failed", payment.status, tossError.code, tossError.message);
  }
  return finish(
    target.cancellation_id,
    "pending",
    payment.status,
    tossError?.code ?? (transportError ? "NETWORK_ERROR" : "NOT_YET_CANCELED"),
    tossError?.message ?? null,
  );
}

const CANCEL_ERRORS: Record<string, { status: number; message: string }> = {
  ORDER_ADMIN_REQUIRED: { status: 403, message: "취소·환불은 관리자만 처리할 수 있습니다." },
  ORDER_STAFF_REQUIRED: { status: 403, message: "권한이 없습니다." },
  ORDER_NOT_FOUND: { status: 404, message: "주문을 찾을 수 없습니다." },
  ORDER_NOT_CANCELABLE: { status: 409, message: "결제완료 상태의 주문만 전액 취소할 수 있습니다." },
  CANCEL_METHOD_UNSUPPORTED: { status: 409, message: "가상계좌 결제는 아직 이 화면에서 환불할 수 없습니다. 토스페이먼츠 관리자 화면에서 처리해 주세요." },
  CANCEL_AMOUNT_MISMATCH: { status: 409, message: "환불 금액이 결제금액과 다릅니다. 화면을 새로고침해 주세요." },
  INVALID_CANCEL_REASON: { status: 400, message: "취소 사유를 입력해 주세요." },
  INVALID_NOTE: { status: 400, message: "거절 사유를 입력해 주세요." },
  NO_OPEN_CANCEL_REQUEST: { status: 409, message: "처리할 취소 요청이 없습니다." },
};

export function mapCancelError(message: string | undefined) {
  const code = Object.keys(CANCEL_ERRORS).find((key) => message?.includes(key));
  return code ? CANCEL_ERRORS[code] : { status: 500, message: "요청을 처리하지 못했습니다." };
}

export async function beginAdminCancel(actorId: string, orderNumber: string, reason: string, expectedAmount: number) {
  const { data, error } = await getSupabaseAdminClient().rpc("admin_begin_cancel", {
    p_actor: actorId,
    p_order_number: orderNumber,
    p_reason: reason,
    p_expected_amount: expectedAmount,
  });
  if (error) return { ok: false as const, ...mapCancelError(error.message) };
  return { ok: true as const, target: data as CancellationTarget & { state: "started" | "in_progress" } };
}

export async function rejectCancelRequest(actorId: string, orderNumber: string, note: string) {
  const { error } = await getSupabaseAdminClient().rpc("admin_reject_cancel_request", {
    p_actor: actorId,
    p_order_number: orderNumber,
    p_note: note,
  });
  return error ? { ok: false as const, ...mapCancelError(error.message) } : { ok: true as const };
}

export type CancelRequestState =
  | "requested"
  | "already_requested"
  | "in_progress"
  | "shipped"
  | "not_cancelable"
  | "invalid_reason"
  | "not_found"
  | "rate_limited";

export const CANCEL_REQUEST_MESSAGES: Record<CancelRequestState, { status: number; message: string }> = {
  requested: { status: 200, message: "취소 요청이 접수되었습니다. 확인 후 처리 결과를 안내해 드리겠습니다." },
  already_requested: { status: 409, message: "이미 취소 요청이 접수된 주문입니다." },
  in_progress: { status: 409, message: "취소가 처리되고 있는 주문입니다." },
  shipped: { status: 409, message: "배송이 시작된 주문은 반품·환불 문의로 접수해 주세요." },
  not_cancelable: { status: 409, message: "결제완료 상태의 주문만 취소 요청할 수 있습니다." },
  invalid_reason: { status: 400, message: "취소 사유를 입력해 주세요." },
  not_found: { status: 404, message: "주문 정보를 확인할 수 없습니다." },
  rate_limited: { status: 429, message: "시도가 너무 많습니다. 15분 후 다시 시도해 주세요." },
};
