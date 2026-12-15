import {
  assertSameOrigin,
  InvalidRequestError,
  readJsonBody,
} from "@/lib/checkout/security";
import { FULFILLMENT_STEPS, isValidOrderNumber } from "@/lib/orders/labels";
import { queueOrderEmails } from "@/lib/email/outbox";
import { OrderAccessError, requireStaff, updateFulfillment } from "@/lib/orders/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orderNumber: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireStaff();
    const { orderNumber } = await params;
    const body = (await readJsonBody(request)) as {
      status?: unknown;
      trackingNumber?: unknown;
    };
    const status = String(body.status ?? "");
    const trackingNumber =
      typeof body.trackingNumber === "string" && body.trackingNumber.trim()
        ? body.trackingNumber.trim().slice(0, 40)
        : null;

    if (!isValidOrderNumber(orderNumber) || !FULFILLMENT_STEPS.includes(status as never)) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }

    // The database re-checks the actor's role and the order's payment state.
    const result = await updateFulfillment(user.id, orderNumber, status, trackingNumber);
    if (!result.ok) {
      return Response.json({ message: result.message }, { status: result.status });
    }
    if (result.data.changed && result.data.fulfillment_status === "shipped") {
      // One shipping email per order (outbox dedupe); never blocks the save.
      await queueOrderEmails(orderNumber, ["order_shipped"]);
    }
    return Response.json(result.data);
  } catch (error) {
    if (error instanceof OrderAccessError) {
      return Response.json({ message: "권한이 없습니다." }, { status: 403 });
    }
    if (error instanceof InvalidRequestError) {
      return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
    }
    return Response.json({ message: "배송 정보를 저장하지 못했습니다." }, { status: 500 });
  }
}
