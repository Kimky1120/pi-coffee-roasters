export type ResultState =
  | { type: "processing"; message: string }
  | {
      type: "success";
      kind: "paid" | "awaiting_deposit";
      message: string;
      receiptUrl: string | null;
    }
  | { type: "error"; message: string };

export type PaymentResultBody = {
  status?: string;
  message?: string;
  receiptUrl?: string | null;
  isTest?: boolean;
};

const PROCESSING_STATUSES = new Set([
  "processing",
  "payment_pending",
  "pending",
  "confirming",
]);

const PROCESSING_MESSAGE = "결제 승인 결과를 안전하게 확인하고 있습니다.";

const FAILURE_MESSAGES: Record<string, string> = {
  canceled: "결제가 취소되었습니다. 결제 금액은 청구되지 않습니다.",
  partially_refunded:
    "이 주문은 일부 환불 처리된 상태입니다. 자세한 내용은 고객센터로 문의해 주세요.",
  refunded: "이 주문은 환불 처리된 상태입니다.",
  payment_failed: "결제가 완료되지 않았습니다. 다시 시도해 주세요.",
  failed: "결제가 완료되지 않았습니다. 다시 시도해 주세요.",
};

const UNKNOWN_STATUS_MESSAGE =
  "결제 상태를 확인할 수 없습니다. 결제 내역을 확인하시거나 고객센터로 문의해 주세요.";

function safeServerMessage(message: unknown): string | null {
  if (typeof message !== "string") return null;
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 200) return null;
  return trimmed;
}

function safeReceiptUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function httpErrorMessage(httpStatus: number): string {
  if (httpStatus === 400 || httpStatus === 422) {
    return "결제 요청 정보가 올바르지 않습니다.";
  }
  if (httpStatus === 401 || httpStatus === 403) {
    return "결제 결과를 확인할 권한이 없습니다. 다시 로그인한 뒤 확인해 주세요.";
  }
  if (httpStatus === 404) {
    return "주문 정보를 찾을 수 없습니다.";
  }
  if (httpStatus === 409) {
    return "주문 상태가 변경되어 결제를 완료하지 못했습니다. 결제 내역을 확인해 주세요.";
  }
  if (httpStatus === 429) {
    return "요청이 많아 결제 결과를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.";
  }
  return "결제 결과를 확인하지 못했습니다. 결제 내역을 확인하시거나 잠시 후 다시 확인해 주세요.";
}

/**
 * Pure classification of a /api/payments/confirm response.
 * Only `paid` with a successful (non-202) HTTP response is a completed payment.
 */
export function classifyPaymentResult(
  httpStatus: number,
  body: PaymentResultBody,
): ResultState {
  const safeBody: PaymentResultBody =
    body && typeof body === "object" ? body : {};
  const status = typeof safeBody.status === "string" ? safeBody.status : "";

  if (httpStatus === 202) {
    return { type: "processing", message: PROCESSING_MESSAGE };
  }

  if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus > 299) {
    return {
      type: "error",
      message: safeServerMessage(safeBody.message) ?? httpErrorMessage(httpStatus),
    };
  }

  if (status === "paid") {
    return {
      type: "success",
      kind: "paid",
      message: "결제가 정상적으로 완료되었습니다.",
      receiptUrl: safeReceiptUrl(safeBody.receiptUrl),
    };
  }

  if (status === "awaiting_deposit") {
    return {
      type: "success",
      kind: "awaiting_deposit",
      message:
        "주문 신청이 완료되었습니다. 아직 결제(입금)는 완료되지 않았습니다. 안내된 계좌로 기한 내 입금해 주세요.",
      receiptUrl: null,
    };
  }

  if (PROCESSING_STATUSES.has(status)) {
    return { type: "processing", message: PROCESSING_MESSAGE };
  }

  const failure = FAILURE_MESSAGES[status];
  if (failure) {
    return { type: "error", message: failure };
  }

  return { type: "error", message: UNKNOWN_STATUS_MESSAGE };
}
