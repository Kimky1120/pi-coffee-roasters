import { NextRequest } from "next/server";
import { getPaymentBackendConfig } from "@/lib/checkout/config";
import {
  assertSameOrigin,
  InvalidRequestError,
  ORDER_LOOKUP_COOKIE,
  parseOrderLookupCookie,
  readJsonBody,
} from "@/lib/checkout/security";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  assertTossPaymentMatches,
  confirmTossPayment,
  getTossPayment,
  type TossPayment,
} from "@/lib/toss/server";
import { syncPaymentAndNotify } from "@/lib/orders/notify";

function readPaymentRequest(value: unknown) {
  if (!value || typeof value !== "object") {
    throw new InvalidRequestError("결제 승인 정보가 올바르지 않습니다.");
  }

  const record = value as Record<string, unknown>;
  const paymentKey = String(record.paymentKey ?? "");
  const orderId = String(record.orderId ?? "");
  const amount = Number(record.amount);

  if (
    paymentKey.length < 1 ||
    paymentKey.length > 200 ||
    !/^[A-Za-z0-9_-]{6,64}$/.test(orderId) ||
    !Number.isInteger(amount) ||
    amount < 0
  ) {
    throw new InvalidRequestError("결제 승인 정보가 올바르지 않습니다.");
  }

  return { paymentKey, orderId, amount };
}

function paymentResponse(payment: TossPayment, orderStatus: string, isTest: boolean) {
  if (["payment_pending", "pending", "confirming", "processing"].includes(orderStatus)) {
    return processingResponse();
  }
  return Response.json({
    status: orderStatus,
    orderId: payment.orderId,
    receiptUrl: payment.receipt?.url ?? null,
    isTest,
  });
}

function processingResponse() {
  return Response.json(
    { status: "processing", message: "결제 결과를 확인 중입니다. 다시 결제하지 말고 잠시 후 결과를 확인해 주세요." },
    { status: 202 },
  );
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const paymentRequest = readPaymentRequest(await readJsonBody(request));
    const lookup = parseOrderLookupCookie(
      request.cookies.get(ORDER_LOOKUP_COOKIE)?.value,
    );
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user && lookup?.orderId !== paymentRequest.orderId) {
      return Response.json(
        { message: "주문 확인 정보가 만료되었습니다." },
        { status: 403 },
      );
    }

    // Validate credentials/live-mode guard before claiming (and mutating) an order.
    const { tossSecretKey, paymentMode } = getPaymentBackendConfig();
    const isTest = paymentMode !== "live";
    const admin = getSupabaseAdminClient();
    const { data: claimData, error: claimError } = await admin.rpc(
      "claim_payment_confirmation_v2",
      {
        p_order_number: paymentRequest.orderId,
        p_payment_key: paymentRequest.paymentKey,
        p_amount: paymentRequest.amount,
        p_lookup_token_hash:
          lookup?.orderId === paymentRequest.orderId ? lookup.tokenHash : "",
        p_user_id: user?.id ?? null,
      },
    );

    if (claimError) {
      if (["42501", "PGRST202"].includes(claimError.code ?? "")) {
        return Response.json({ message: "결제 서버 설정 점검이 필요합니다." }, { status: 503 });
      }
      return Response.json(
        { message: "주문과 결제 정보를 확인할 수 없습니다." },
        { status: 400 },
      );
    }

    const claim = claimData as {
      state?: string;
      idempotency_key?: string;
    } | null;

    if (claim?.state === "already_confirmed") {
      try {
        const payment = await getTossPayment(tossSecretKey, paymentRequest.paymentKey);
        assertTossPaymentMatches({ payment, ...paymentRequest });
        return paymentResponse(payment, await syncPaymentAndNotify(payment), isTest);
      } catch {
        return processingResponse();
      }
    }

    if (claim?.state === "processing") {
      return processingResponse();
    }

    if (claim?.state !== "claimed" || !claim.idempotency_key) {
      throw new Error("Payment confirmation could not be claimed.");
    }

    try {
      const payment = await confirmTossPayment({
        secretKey: tossSecretKey,
        ...paymentRequest,
        idempotencyKey: claim.idempotency_key,
      });
      assertTossPaymentMatches({ payment, ...paymentRequest });
      return paymentResponse(payment, await syncPaymentAndNotify(payment), isTest);
    } catch {
      try {
        const payment = await getTossPayment(
          tossSecretKey,
          paymentRequest.paymentKey,
        );
        assertTossPaymentMatches({ payment, ...paymentRequest });
        return paymentResponse(payment, await syncPaymentAndNotify(payment), isTest);
      } catch {
        // A transport/4xx/DB error is not proof of payment failure. Only a
        // verified provider response (ABORTED/EXPIRED) may persist a failure.
        return processingResponse();
      }
    }
  } catch (error) {
    if (error instanceof InvalidRequestError) {
      return Response.json({ message: error.message }, { status: 400 });
    }

    return Response.json(
      { message: "결제 승인 결과를 확인하지 못했습니다." },
      { status: 500 },
    );
  }
}
