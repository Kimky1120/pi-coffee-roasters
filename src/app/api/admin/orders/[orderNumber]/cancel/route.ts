import { assertSameOrigin, InvalidRequestError, readJsonBody } from "@/lib/checkout/security";
import { beginAdminCancel, executeCancellation } from "@/lib/orders/cancel";
import { isValidOrderNumber } from "@/lib/orders/labels";
import { OrderAccessError, requireStaff } from "@/lib/orders/server";

const OUTCOME_MESSAGES = {
  completed: "전액 취소가 완료되었습니다. 토스페이먼츠에서 취소 상태를 확인했습니다.",
  failed: "토스페이먼츠가 취소를 거절했습니다. 사유를 확인해 주세요.",
  pending: "취소 결과를 아직 확인하지 못했습니다. 잠시 후 '취소 상태 다시 확인'을 눌러 주세요. 중복 취소는 발생하지 않습니다.",
} as const;

// Admin only. The database re-checks the role, payment state and amount,
// and allows only one in-flight cancellation per order.
export async function POST(request: Request, { params }: { params: Promise<{ orderNumber: string }> }) {
  try {
    assertSameOrigin(request);
    const { user, role } = await requireStaff();
    if (role !== "admin") {
      return Response.json({ message: "취소·환불은 관리자만 처리할 수 있습니다." }, { status: 403 });
    }
    const { orderNumber } = await params;
    const body = (await readJsonBody(request)) as { reason?: unknown; expectedAmount?: unknown; confirmed?: unknown };
    if (!isValidOrderNumber(orderNumber) || body.confirmed !== true || !Number.isSafeInteger(body.expectedAmount)) {
      return Response.json({ message: "취소 금액 확인이 필요합니다." }, { status: 400 });
    }
    const begun = await beginAdminCancel(user.id, orderNumber, String(body.reason ?? ""), Number(body.expectedAmount));
    if (!begun.ok) return Response.json({ message: begun.message }, { status: begun.status });

    const outcome = await executeCancellation(begun.target);
    return Response.json(
      { state: outcome.state, code: outcome.code, message: OUTCOME_MESSAGES[outcome.state] },
      { status: outcome.state === "failed" ? 409 : outcome.state === "pending" ? 202 : 200 },
    );
  } catch (error) {
    if (error instanceof OrderAccessError) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
    if (error instanceof InvalidRequestError) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }
    return Response.json({ message: "취소를 처리하지 못했습니다. 상태를 다시 확인해 주세요." }, { status: 500 });
  }
}
