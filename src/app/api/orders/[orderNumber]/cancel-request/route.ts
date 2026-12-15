import { assertSameOrigin, InvalidRequestError, readJsonBody } from "@/lib/checkout/security";
import { CANCEL_REQUEST_MESSAGES, type CancelRequestState } from "@/lib/orders/cancel";
import { isValidOrderNumber } from "@/lib/orders/labels";
import { getSessionUser } from "@/lib/orders/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request, { params }: { params: Promise<{ orderNumber: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await getSessionUser();
    if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
    const { orderNumber } = await params;
    const body = (await readJsonBody(request)) as { reason?: unknown };
    if (!isValidOrderNumber(orderNumber)) {
      return Response.json(CANCEL_REQUEST_MESSAGES.not_found, { status: 404 });
    }
    // Ownership is enforced in the database with the session user's id.
    const { data, error } = await getSupabaseAdminClient().rpc("member_request_cancel", {
      p_user_id: user.id,
      p_order_number: orderNumber,
      p_reason: String(body.reason ?? "").slice(0, 500),
    });
    if (error) throw error;
    const state = ((data as { state?: string })?.state ?? "not_found") as CancelRequestState;
    const mapped = CANCEL_REQUEST_MESSAGES[state] ?? CANCEL_REQUEST_MESSAGES.not_found;
    return Response.json({ state, message: mapped.message }, { status: mapped.status });
  } catch (error) {
    if (error instanceof InvalidRequestError) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }
    return Response.json({ message: "취소 요청을 처리하지 못했습니다." }, { status: 500 });
  }
}
