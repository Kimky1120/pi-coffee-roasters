import {
  courierName,
  formatDateTime,
  formatWon,
  fulfillmentLabel,
  itemOptionText,
  paymentLabel,
  paymentTone,
  trackingUrl,
  type OrderDetail,
} from "@/lib/orders/labels";

const TONE_CLASS = {
  ok: "border-[#0f3025]/30 bg-[#0f3025]/[0.06] text-[#0f3025]",
  warn: "border-amber-700/30 bg-amber-50 text-amber-800",
  bad: "border-red-700/25 bg-red-50 text-red-700",
  muted: "border-border bg-surface text-foreground/60",
} as const;

export function StatusBadge({
  label,
  tone = "muted",
}: {
  label: string;
  tone?: keyof typeof TONE_CLASS;
}) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center rounded-full border px-2.5 text-xs font-medium ${TONE_CLASS[tone]}`}
    >
      {label}
    </span>
  );
}

export function PaymentBadge({ status }: { status: string }) {
  return <StatusBadge label={paymentLabel(status)} tone={paymentTone(status)} />;
}

export function FulfillmentBadge({
  order,
}: {
  order: Pick<OrderDetail, "status" | "payment_status" | "fulfillment_status">;
}) {
  const label = fulfillmentLabel(order);
  if (label === "-") return <span className="text-xs text-foreground/40">-</span>;
  return (
    <StatusBadge
      label={label}
      tone={order.fulfillment_status === "delivered" ? "ok" : "muted"}
    />
  );
}

export function TrackingInfo({
  courier,
  trackingNumber,
}: {
  courier: string;
  trackingNumber: string | null;
}) {
  if (!trackingNumber) return <span className="text-foreground/45">송장번호 등록 전</span>;
  const url = trackingUrl(courier, trackingNumber);
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>
        {courierName(courier)} {trackingNumber}
      </span>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-medium text-primary underline underline-offset-4"
        >
          배송조회
        </a>
      )}
    </span>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-sm border border-border bg-background">
      <h2 className="border-b border-border px-5 py-3.5 text-sm font-medium text-primary sm:px-6">
        {title}
      </h2>
      <div className="px-5 py-4 sm:px-6">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_1fr] gap-3 py-1.5 text-sm sm:grid-cols-[110px_1fr]">
      <dt className="text-foreground/50">{label}</dt>
      <dd className="min-w-0 break-words text-foreground/85">{children}</dd>
    </div>
  );
}

/** Order detail for members, guests (masked data) and staff. */
export function OrderDetailView({
  order,
  masked = false,
}: {
  order: OrderDetail;
  masked?: boolean;
}) {
  return (
    <div className="grid gap-5">
      <Section title="주문 정보">
        <dl>
          <Row label="주문번호">
            <span className="font-mono text-[13px]">{order.order_number}</span>
          </Row>
          <Row label="주문일시">{formatDateTime(order.created_at)}</Row>
          <Row label="결제상태">
            <PaymentBadge status={order.payment_status} />
          </Row>
          <Row label="배송상태">
            <FulfillmentBadge order={order} />
          </Row>
          {(order.fulfillment_status === "shipped" ||
            order.fulfillment_status === "delivered" ||
            order.tracking_number) && (
            <Row label="송장번호">
              <TrackingInfo courier={order.courier} trackingNumber={order.tracking_number} />
            </Row>
          )}
        </dl>
      </Section>

      <Section title="주문 상품">
        <ul className="divide-y divide-border">
          {order.items.map((item, index) => (
            <li key={`${item.product_slug ?? item.product_name}-${index}`} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{item.product_name}</p>
                <p className="mt-1 text-xs text-foreground/55">
                  {itemOptionText(item)} · {item.quantity}개
                </p>
              </div>
              {typeof item.line_total === "number" && (
                <span className="shrink-0 text-sm text-foreground/80">{formatWon(item.line_total)}</span>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="결제 정보">
        <dl>
          <Row label="상품금액">{formatWon(order.subtotal)}</Row>
          <Row label="배송비">{formatWon(order.shipping_fee)}</Row>
          <Row label="결제금액">
            <span className="font-medium text-primary">{formatWon(order.total_amount)}</span>
          </Row>
          <Row label="결제수단">{order.payment?.method ?? "-"}</Row>
          <Row label="결제일시">{formatDateTime(order.payment?.approved_at ?? order.paid_at)}</Row>
          {order.payment?.receipt_url && (
            <Row label="영수증">
              <a
                href={order.payment.receipt_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-4"
              >
                카드 영수증 보기
              </a>
            </Row>
          )}
        </dl>
      </Section>

      <Section title="배송지 정보">
        <dl>
          <Row label="받는 분">{order.recipient.name}</Row>
          <Row label="연락처">{order.recipient.phone}</Row>
          <Row label="주소">
            ({order.recipient.postal_code}) {order.recipient.address_line1}
            {order.recipient.address_line2 ? ` ${order.recipient.address_line2}` : ""}
            {masked && <span className="text-foreground/45"> (상세주소 비공개)</span>}
          </Row>
          {!masked && order.recipient.delivery_memo && (
            <Row label="배송메모">{order.recipient.delivery_memo}</Row>
          )}
        </dl>
      </Section>

      <Section title="주문자 정보">
        <dl>
          <Row label="이름">{order.orderer.name}</Row>
          <Row label="연락처">{order.orderer.phone}</Row>
          <Row label="이메일">{order.orderer.email}</Row>
        </dl>
      </Section>
    </div>
  );
}
