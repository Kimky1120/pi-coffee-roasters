import {
  assertSameOrigin,
  InvalidRequestError,
  readJsonBody,
} from "@/lib/checkout/security";
import { ClientKeyConfigError } from "@/lib/orders/client-key";
import { isValidOrderNumber } from "@/lib/orders/labels";
import { lookupGuestOrder } from "@/lib/orders/server";

const NOT_FOUND_MESSAGE =
  "일치하는 비회원 주문을 찾을 수 없습니다. 주문번호와 주문자 휴대폰 번호를 확인해 주세요.";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await readJsonBody(request)) as {
      orderNumber?: unknown;
      phone?: unknown;
    };
    const orderNumber = String(body.orderNumber ?? "").trim();
    const phoneDigits = String(body.phone ?? "").replace(/\D/g, "");

    // Malformed input still goes to the database so it counts toward limits.
    const result = await lookupGuestOrder(
      isValidOrderNumber(orderNumber) ? orderNumber : "invalid",
      /^01\d{8,9}$/.test(phoneDigits) ? phoneDigits : "invalid",
    );

    if (result.state === "rate_limited") {
      return Response.json(
        { message: "조회 시도가 너무 많습니다. 15분 후 다시 시도해 주세요." },
        { status: 429, headers: { "Retry-After": "900" } },
      );
    }
    if (result.state !== "ok") {
      return Response.json({ message: NOT_FOUND_MESSAGE }, { status: 404 });
    }
    return Response.json(
      { order: result.order },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof ClientKeyConfigError) {
      return Response.json(
        { message: "비회원 주문 서비스를 일시적으로 이용할 수 없습니다. 고객센터로 문의해 주세요." },
        { status: 503 },
      );
    }
    if (error instanceof InvalidRequestError) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }
    return Response.json(
      { message: "주문을 조회하지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
}
