import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminCancelPanel } from "@/components/admin/AdminCancelPanel";
import { CopyRow } from "@/components/admin/CopyButton";
import { FulfillmentForm } from "@/components/admin/FulfillmentForm";
import { OrderDetailView, StatusBadge } from "@/components/orders/OrderDetailView";
import { requireStaffPage } from "@/lib/orders/admin-guard";
import { formatDateTime, fulfillmentStepLabel, isShippable } from "@/lib/orders/labels";
import { getAdminOrder } from "@/lib/orders/server";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const { user, role } = await requireStaffPage();
  const { orderNumber } = await params;
  const order = await getAdminOrder(user.id, decodeURIComponent(orderNumber));
  if (!order) notFound();

  const staff = order.staff;
  const payment = order.payment;

  return (
    <div className="grid gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/admin" className="text-sm text-[#0f3025]/70 underline-offset-4 hover:underline">
            ← 주문 목록
          </Link>
          <h1 className="mt-2 break-all font-mono text-lg font-semibold text-[#0f3025] sm:text-xl">
            {order.order_number}
          </h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {staff?.is_test && <StatusBadge label="테스트 주문 (실결제 아님)" tone="warn" />}
            {order.cancel_request?.status === "requested" && <StatusBadge label="취소 요청" tone="bad" />}
            {staff?.expired_at && order.payment_status === "pending" && <StatusBadge label="결제 미진행 만료" />}
            <StatusBadge label={order.is_member_order ? "회원 주문" : "비회원 주문"} />
          </div>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px] lg:items-start">
        <OrderDetailView order={order} />

        <aside className="grid gap-5 lg:sticky lg:top-24">
          <section className="rounded-lg border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0f3025]">빠른 복사</h2>
            <div className="mt-2 divide-y divide-border">
              <CopyRow label="받는 분" value={order.recipient.name} />
              <CopyRow label="연락처" value={order.recipient.phone} />
              <CopyRow
                label="배송지"
                value={`(${order.recipient.postal_code}) ${order.recipient.address_line1} ${order.recipient.address_line2 ?? ""}`.trim()}
              />
              <CopyRow label="송장번호" value={order.tracking_number} />
              <CopyRow label="주문번호" value={order.order_number} />
            </div>
          </section>

          <section className="rounded-lg border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0f3025]">취소·환불</h2>
            <AdminCancelPanel order={order} isAdmin={role === "admin"} />
          </section>

          <section className="rounded-lg border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0f3025]">배송 처리</h2>
            <FulfillmentForm
              orderNumber={order.order_number}
              currentStatus={order.fulfillment_status}
              currentTracking={order.tracking_number}
              shippable={isShippable(order)}
              isAdmin={role === "admin"}
            />
          </section>

          <section className="rounded-lg border border-border bg-white p-5 text-sm">
            <h2 className="text-sm font-semibold text-[#0f3025]">결제 상세 (내부)</h2>
            <dl className="mt-3 grid grid-cols-[96px_1fr] gap-y-1.5 text-foreground/80">
              <dt className="text-foreground/50">토스 상태</dt>
              <dd>{payment?.toss_status ?? "-"}</dd>
              <dt className="text-foreground/50">승인 금액</dt>
              <dd>{typeof payment?.amount === "number" ? `${payment.amount.toLocaleString("ko-KR")}원` : "-"}</dd>
              <dt className="text-foreground/50">승인 시도</dt>
              <dd>{payment?.confirmation_attempts ?? "-"}</dd>
              {payment?.failure_code && (
                <>
                  <dt className="text-foreground/50">실패 코드</dt>
                  <dd className="break-all">{payment.failure_code}</dd>
                </>
              )}
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-foreground/50">
              토스페이먼츠 관리자 화면에서 직접 취소한 결제도 웹훅 또는 정리 작업으로 주문 상태에 반영됩니다.
            </p>
          </section>

          <section className="rounded-lg border border-border bg-white p-5 text-sm">
            <h2 className="text-sm font-semibold text-[#0f3025]">배송 처리 이력</h2>
            {staff && staff.events.length > 0 ? (
              <ol className="mt-3 grid gap-2">
                {staff.events.map((event, index) => (
                  <li key={index} className="text-xs text-foreground/70">
                    <span className="text-foreground/45">{formatDateTime(event.created_at)}</span>{" "}
                    {fulfillmentStepLabel(event.from_status)} → {fulfillmentStepLabel(event.to_status)}
                    {event.tracking_number && <span className="font-mono"> · {event.tracking_number}</span>}
                    <span className="text-foreground/45"> ({event.actor_role === "admin" ? "관리자" : "직원"})</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-xs text-foreground/50">아직 처리 이력이 없습니다.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
