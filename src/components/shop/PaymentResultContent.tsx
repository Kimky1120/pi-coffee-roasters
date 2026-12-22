"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import { clearCart } from "@/lib/cart";
import {
  classifyPaymentResult,
  type PaymentResultBody,
  type ResultState,
} from "@/lib/checkout/payment-result";

const MAX_ATTEMPTS = 6;
const RETRY_DELAY_MS = 1500;

const INITIAL_RESULT: ResultState = {
  type: "processing",
  message: "결제 승인 결과를 안전하게 확인하고 있습니다.",
};

const EXHAUSTED_MESSAGE =
  "결제 승인 확인이 아직 진행 중입니다. 결제가 완료되었는지 확정되지 않았으니, 잠시 후 아래 버튼으로 다시 확인해 주세요.";

// One network request per (payment, check, attempt). React StrictMode in
// development mounts effects twice; aborting the first fetch does not stop
// the server, so without sharing it the server received two confirm calls.
const inflightConfirms = new Map<string, Promise<{ status: number; body: PaymentResultBody }>>();

function requestConfirm(key: string, payload: { paymentKey: string; orderId: string; amount: number }) {
  let pending = inflightConfirms.get(key);
  if (!pending) {
    pending = fetch("/api/payments/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(async (response) => ({ status: response.status, body: await readBody(response) }));
    inflightConfirms.set(key, pending);
    pending.finally(() => {
      setTimeout(() => inflightConfirms.delete(key), 5_000);
    }).catch(() => undefined);
  }
  return pending;
}

async function readBody(response: Response): Promise<PaymentResultBody> {
  try {
    const parsed: unknown = await response.json();
    return parsed && typeof parsed === "object"
      ? (parsed as PaymentResultBody)
      : {};
  } catch {
    return {};
  }
}

export function PaymentResultContent({
  paymentKey,
  orderId,
  amount,
  isMember = false,
}: {
  paymentKey: string;
  orderId: string;
  amount: string;
  isMember?: boolean;
}) {
  const [result, setResult] = useState<ResultState>(INITIAL_RESULT);
  const [exhausted, setExhausted] = useState(false);
  const [isTestOrder, setIsTestOrder] = useState(false);
  const [checkNonce, setCheckNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    async function confirmPayment(attempt: number) {
      if (signal.aborted) return;

      if (!paymentKey || !orderId || !/^\d+$/.test(amount)) {
        setResult({
          type: "error",
          message: "결제 결과 주소가 올바르지 않습니다.",
        });
        return;
      }

      let httpStatus: number;
      let next: ResultState;
      try {
        const response = await requestConfirm(`${paymentKey}|${checkNonce}|${attempt}`, {
          paymentKey,
          orderId,
          amount: Number(amount),
        });
        if (signal.aborted) return;
        httpStatus = response.status;
        next = classifyPaymentResult(httpStatus, response.body);
        setIsTestOrder(response.body.isTest === true);
      } catch {
        if (signal.aborted) return;
        setResult({
          type: "error",
          message:
            "결제 결과를 확인하지 못했습니다. 네트워크 연결을 확인한 뒤 다시 확인해 주세요.",
        });
        return;
      }

      if (signal.aborted) return;

      if (next.type === "processing") {
        if (attempt + 1 < MAX_ATTEMPTS) {
          setResult(next);
          retryTimer = setTimeout(() => {
            retryTimer = null;
            void confirmPayment(attempt + 1);
          }, RETRY_DELAY_MS);
          return;
        }
        setExhausted(true);
        setResult({ type: "processing", message: EXHAUSTED_MESSAGE });
        return;
      }

      if (
        next.type === "success" &&
        httpStatus >= 200 &&
        httpStatus <= 299 &&
        httpStatus !== 202
      ) {
        clearCart();
      }

      setResult(next);
    }

    void confirmPayment(0);

    return () => {
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [amount, orderId, paymentKey, checkNonce]);

  function recheck() {
    setExhausted(false);
    setResult(INITIAL_RESULT);
    setCheckNonce((value) => value + 1);
  }

  const isPaid = result.type === "success" && result.kind === "paid";
  const isAwaitingDeposit =
    result.type === "success" && result.kind === "awaiting_deposit";

  const Icon = isPaid
    ? CheckCircle2
    : result.type === "error"
      ? XCircle
      : Clock3;

  const title =
    result.type === "processing"
      ? exhausted
        ? "결제 확인이 지연되고 있습니다"
        : "결제 확인 중"
      : isPaid
        ? isTestOrder
          ? "테스트 주문이 접수되었습니다"
          : "주문이 접수되었습니다"
        : isAwaitingDeposit
          ? isTestOrder
            ? "테스트 주문 신청이 접수되었습니다"
            : "주문 신청이 접수되었습니다"
          : "결제를 확인해 주세요";
  const showTestNotice = result.type === "success" && isTestOrder;

  return (
    <main className="flex min-h-[calc(100vh-4rem)] flex-1 items-center justify-center bg-background px-6 py-28">
      <div className="w-full max-w-lg text-center">
        <Icon
          className={`mx-auto h-12 w-12 ${
            result.type === "error" ? "text-red-700" : "text-primary"
          }`}
          strokeWidth={1.5}
          aria-hidden
        />
        <h1 className="mt-6 font-display text-4xl font-medium text-primary">
          {title}
        </h1>
        <p
          className="mt-5 text-sm leading-7 text-foreground/65"
          role="status"
          aria-live="polite"
        >
          {result.message}
        </p>
        {showTestNotice && (
          <p className="mt-4 rounded-sm bg-primary/5 px-4 py-3 text-sm leading-6 text-foreground/70">
            테스트 결제 환경에서 처리된 주문입니다. 실제 결제·출금과 상품 배송은
            이루어지지 않습니다.
          </p>
        )}
        {orderId && (
          <p className="mt-3 text-xs text-foreground/45">주문번호 {orderId}</p>
        )}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          {result.type === "processing" && exhausted && (
            <button
              type="button"
              onClick={recheck}
              className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-8 text-sm text-background"
            >
              결제 결과 다시 확인
            </button>
          )}
          {result.type === "error" ? (
            <Link
              href="/cart"
              className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-8 text-sm text-background"
            >
              장바구니로 돌아가기
            </Link>
          ) : (
            <Link
              href="/"
              className={
                result.type === "processing" && exhausted
                  ? "inline-flex h-12 items-center justify-center rounded-full border border-primary px-8 text-sm text-primary"
                  : "inline-flex h-12 items-center justify-center rounded-full bg-primary px-8 text-sm text-background"
              }
            >
              홈으로 이동
            </Link>
          )}
          {isPaid && result.type === "success" && result.receiptUrl && (
            <a
              href={result.receiptUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center justify-center rounded-full border border-primary px-8 text-sm text-primary"
            >
              영수증 보기
            </a>
          )}
          {result.type === "success" && (
            <Link
              href={
                isMember
                  ? `/account/orders/${encodeURIComponent(orderId)}`
                  : "/order-lookup"
              }
              className="inline-flex h-12 items-center justify-center rounded-full border border-primary px-8 text-sm text-primary"
            >
              {isMember ? "주문내역 보기" : "비회원 주문 조회"}
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
