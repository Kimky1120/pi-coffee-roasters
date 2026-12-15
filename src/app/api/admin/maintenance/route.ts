import { assertSameOrigin, InvalidRequestError } from "@/lib/checkout/security";
import { runOrderMaintenance } from "@/lib/orders/maintenance";
import { OrderAccessError, requireStaff } from "@/lib/orders/server";

// Manual run of the maintenance job (admin only); no scheduler required.
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { role } = await requireStaff();
    if (role !== "admin") return Response.json({ message: "관리자만 실행할 수 있습니다." }, { status: 403 });
    return Response.json(await runOrderMaintenance());
  } catch (error) {
    if (error instanceof OrderAccessError) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
    if (error instanceof InvalidRequestError) return Response.json({ message: "허용되지 않은 요청입니다." }, { status: 400 });
    return Response.json({ message: "정리 작업을 완료하지 못했습니다." }, { status: 500 });
  }
}
