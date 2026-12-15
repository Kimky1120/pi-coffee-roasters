import { createHmac, timingSafeEqual } from "node:crypto";
import { getPaymentBackendConfig } from "@/lib/checkout/config";
import {
  InvalidRequestError,
  readJsonBody,
} from "@/lib/checkout/security";
import {
  getTossPayment,
  getTossPaymentByOrderId,
  type TossPayment,
} from "@/lib/toss/server";
import { syncPaymentAndNotify } from "@/lib/orders/notify";

const SUPPORTED_EVENTS = new Set([
  "PAYMENT_STATUS_CHANGED",
  "DEPOSIT_CALLBACK",
  "CANCEL_STATUS_CHANGED",
]);

const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

function secretsMatch(expected: unknown, received: unknown) {
  if (typeof expected !== "string" || typeof received !== "string") return false;
  if (!expected || expected.length !== received.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

const SIGNATURE_MAX_SKEW_MS = 5 * 60 * 1000;

// Toss signs every webhook: HMAC-SHA256("{payload}:{transmission-time}") with
// the 보안 키, sent as "v1:<base64>[,v1:<base64>]". Enforced only when
// TOSS_WEBHOOK_SECRET is configured; the API re-query below applies either way.
function hasValidSignature(request: Request, rawBody: string) {
  const securityKey = process.env.TOSS_WEBHOOK_SECRET;
  if (!securityKey) return true;

  const signatureHeader = request.headers.get("tosspayments-webhook-signature") ?? "";
  const transmissionTime =
    request.headers.get("tosspayments-webhook-transmission-time") ?? "";
  if (!signatureHeader || !transmissionTime) return false;

  const sentAt = Date.parse(transmissionTime);
  if (Number.isFinite(sentAt) && Math.abs(Date.now() - sentAt) > SIGNATURE_MAX_SKEW_MS) {
    return false;
  }

  const expected = createHmac("sha256", securityKey)
    .update(`${rawBody}:${transmissionTime}`)
    .digest();
  return signatureHeader.split(",").some((part) => {
    const value = part.trim();
    if (!value.startsWith("v1:")) return false;
    const received = Buffer.from(value.slice(3), "base64");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.clone().text();
    if (!hasValidSignature(request, rawBody)) {
      return Response.json({ received: false }, { status: 401 });
    }
    const body = (await readJsonBody(request)) as {
      eventType?: unknown;
      orderId?: unknown;
      secret?: unknown;
      data?: { paymentKey?: unknown };
    };
    // DEPOSIT_CALLBACK has no eventType wrapper: { createdAt, secret, status, transactionKey, orderId }.
    const isDepositCallback =
      body.eventType === "DEPOSIT_CALLBACK" ||
      (body.eventType === undefined &&
        typeof body.orderId === "string" &&
        typeof body.secret === "string");
    const eventType = isDepositCallback
      ? "DEPOSIT_CALLBACK"
      : String(body.eventType ?? "");

    if (!SUPPORTED_EVENTS.has(eventType)) {
      return Response.json({ received: true });
    }

    // The payload is never trusted: the payment is always re-read from the
    // Toss API with our secret key, and only that response is persisted.
    const { tossSecretKey } = getPaymentBackendConfig();
    let payment: TossPayment;

    if (isDepositCallback) {
      const orderId = String(body.orderId ?? "");
      if (!ORDER_ID_PATTERN.test(orderId)) {
        throw new InvalidRequestError("Invalid webhook payload.");
      }
      payment = await getTossPaymentByOrderId(tossSecretKey, orderId);
      if (!secretsMatch(payment.secret, body.secret)) {
        throw new InvalidRequestError("Invalid webhook secret.");
      }
    } else {
      const paymentKey = String(body.data?.paymentKey ?? "");
      if (!paymentKey || paymentKey.length > 200) {
        throw new InvalidRequestError("Invalid webhook payload.");
      }
      payment = await getTossPayment(tossSecretKey, paymentKey);
    }

    await syncPaymentAndNotify(payment);
    return Response.json({ received: true });
  } catch (error) {
    if (error instanceof InvalidRequestError) {
      return Response.json({ received: false }, { status: 400 });
    }

    return Response.json({ received: false }, { status: 500 });
  }
}
