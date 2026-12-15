import { assertSameOrigin, InvalidRequestError, readJsonBody } from "@/lib/checkout/security";
import { rejectCancelRequest } from "@/lib/orders/cancel";
import { isValidOrderNumber } from "@/lib/orders/labels";
import { OrderAccessError, requireStaff } from "@/lib/orders/server";

export async function POST(request: Request, { params }: { params: Promise<{ orderNumber: string }> }) {
  try {
    assertSameOrigin(request);
    const { user, role } = await requireStaff();
    if (role !== "admin") {
      return Response.json({ message: "취소 요청 처리는 관리자만 할 수 있습니다." }, { status: 403 });
    }
    const { orderNumber } = await params;
    const body = (await readJsonBody(request)) as { note?: unknown };
    if (!isValidOrderNumber(orderNumber)) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }
    const result = await rejectCancelRequest(user.id, orderNumber, String(body.note ?? "").slice(0, 500));
    if (!result.ok) return Response.json({ message: result.message }, { status: result.status });
    return Response.json({ message: "취소 요청을 거절 처리했습니다." });
  } catch (error) {
    if (error instanceof OrderAccessError) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
    if (error instanceof InvalidRequestError) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }
    return Response.json({ message: "처리하지 못했습니다." }, { status: 500 });
  }
}
