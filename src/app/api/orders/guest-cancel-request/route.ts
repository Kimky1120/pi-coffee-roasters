import { assertSameOrigin, InvalidRequestError, readJsonBody } from "@/lib/checkout/security";
import { CANCEL_REQUEST_MESSAGES, type CancelRequestState } from "@/lib/orders/cancel";
import { ClientKeyConfigError } from "@/lib/orders/client-key";
import { isValidOrderNumber } from "@/lib/orders/labels";
import { getClientHash } from "@/lib/orders/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await readJsonBody(request)) as { orderNumber?: unknown; phone?: unknown; reason?: unknown };
    const orderNumber = String(body.orderNumber ?? "").trim();
    const phoneDigits = String(body.phone ?? "").replace(/\D/g, "");
    // Same proof (order number + orderer phone) and rate limits as guest lookup.
    const { data, error } = await getSupabaseAdminClient().rpc("guest_request_cancel", {
      p_order_number: isValidOrderNumber(orderNumber) ? orderNumber : "invalid",
      p_phone_digits: /^01\d{8,9}$/.test(phoneDigits) ? phoneDigits : "invalid",
      p_client_hash: await getClientHash(),
      p_reason: String(body.reason ?? "").slice(0, 500),
    });
    if (error) throw error;
    const state = ((data as { state?: string })?.state ?? "not_found") as CancelRequestState;
    const mapped = CANCEL_REQUEST_MESSAGES[state] ?? CANCEL_REQUEST_MESSAGES.not_found;
    return Response.json({ state, message: mapped.message }, { status: mapped.status });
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
    return Response.json({ message: "취소 요청을 처리하지 못했습니다." }, { status: 500 });
  }
}
