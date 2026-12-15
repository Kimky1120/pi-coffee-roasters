import Link from "next/link";
import { ArrowRight, Phone } from "lucide-react";
import {
  RETURN_POLICY,
  SHIPPING_POLICY,
  SHIPPING_POLICY_PATH,
} from "@/constants/policy";
import { formatPrice } from "@/data/shop";

/**
 * 모든 판매 상품 상세페이지 하단에 동일하게 노출되는 배송·교환·반품·환불 안내.
 * 배송비·무료배송 기준·제주 추가 배송비는 결제 서버와 같은 설정 값을 전달받는다.
 */
export function ShippingPolicySummary({
  shippingFee,
  freeShippingThreshold,
  remoteAreaFee,
}: {
  shippingFee: number;
  freeShippingThreshold: number | null;
  remoteAreaFee: number;
}) {
  const shippingRows = [
    {
      label: "배송 방법",
      value: `${SHIPPING_POLICY.method} (${SHIPPING_POLICY.courier})`,
    },
    { label: "배송 지역", value: SHIPPING_POLICY.region },
    { label: "배송비", value: `${formatPrice(shippingFee)}원` },
    {
      label: "무료배송",
      value:
        freeShippingThreshold === null
          ? "해당 없음"
          : `상품 구매금액 ${formatPrice(freeShippingThreshold)}원 이상`,
    },
    {
      label: "제주·도서산간",
      value: `추가 배송비 ${formatPrice(remoteAreaFee)}원 (무료배송 주문에도 별도 적용)`,
    },
    {
      label: "출고 기간",
      value: `${SHIPPING_POLICY.dispatchPeriod} (${SHIPPING_POLICY.businessDayNote.replace(/\.$/, "")})`,
    },
  ];

  const returnRows = [
    { label: "신청 기간", value: RETURN_POLICY.requestPeriod },
    {
      label: "단순변심",
      value: `반품 배송비 편도 ${formatPrice(RETURN_POLICY.oneWayFee)}원 또는 왕복 ${formatPrice(RETURN_POLICY.roundTripFee)}원 (고객 부담)`,
    },
    {
      label: "불량·오배송",
      value: "배송비 판매자 부담",
    },
    { label: "환불", value: `${RETURN_POLICY.refundPeriod} 처리` },
    { label: "반품 주소", value: RETURN_POLICY.returnAddress },
  ];

  return (
    <section
      aria-labelledby="shipping-policy-summary-title"
      className="border-t border-black/10 bg-background px-5 py-10 sm:px-8 sm:py-14"
    >
      <span className="font-sans text-xs tracking-[0.2em] text-primary/50">
        SHIPPING &amp; RETURNS
      </span>
      <h2
        id="shipping-policy-summary-title"
        className="mt-3 font-display text-3xl font-medium tracking-tight text-primary sm:text-4xl"
      >
        배송·교환·반품 안내
      </h2>
      <p className="mt-4 break-keep text-sm leading-7 text-foreground/65">
        파이커피로스터스에서 판매하는 모든 원두 상품에 동일하게 적용되며,
        관련 법령이 소비자에게 더 유리한 경우 관련 법령이 우선합니다.
      </p>

      <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-10">
        <PolicyList title="배송 안내" rows={shippingRows} />
        <PolicyList title="교환·반품·환불" rows={returnRows} />
      </div>

      <ul className="mt-8 flex list-disc flex-col gap-2 break-keep pl-5 text-xs leading-6 text-foreground/60 sm:text-sm sm:leading-7">
        <li>{SHIPPING_POLICY.deliveryNote}</li>
        <li>
          단순변심 반품 시 고객이 최초 배송비를 부담한 경우 편도{" "}
          {formatPrice(RETURN_POLICY.oneWayFee)}원, 무료배송 주문의 전체 반품
          등 판매자가 최초 배송비를 부담한 경우 왕복{" "}
          {formatPrice(RETURN_POLICY.roundTripFee)}원이 적용됩니다.
        </li>
        {freeShippingThreshold !== null && (
          <li>
            무료배송 주문의 일부 상품을 단순변심으로 반품하여 남은 상품금액이{" "}
            {formatPrice(freeShippingThreshold)}원 미만이 되는 경우, 편도 반품
            배송비 외에 무료로 적용되었던 최초 배송비{" "}
            {formatPrice(shippingFee)}원이 추가로 부담될 수 있습니다.
          </li>
        )}
        <li>
          상품 불량, 오배송, 표시·광고 또는 계약 내용과 다른 상품은 배송비를
          판매자가 부담하며, 공급받은 날부터 3개월 이내, 그 사실을 안 날 또는
          알 수 있었던 날부터 30일 이내에 청약철회할 수 있습니다.
        </li>
        <li>
          카드 결제 취소 후 실제 환급 반영 시점은 카드사에 따라 달라질 수
          있습니다.
        </li>
      </ul>

      <div className="mt-8 flex flex-col gap-4 rounded-sm bg-primary/5 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <div className="text-sm leading-6">
            <span className="text-foreground/60">교환·반품 접수 고객센터 </span>
            <a
              href={`tel:${RETURN_POLICY.contactPhone}`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {RETURN_POLICY.contactPhone}
            </a>
          </div>
        </div>
        <Link
          href={SHIPPING_POLICY_PATH}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          배송·교환·반품 안내 전체 보기
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

function PolicyList({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string }[];
}) {
  return (
    <div>
      <h3 className="text-sm font-medium text-primary">{title}</h3>
      <dl className="mt-3 border-t border-border">
        {rows.map((row) => (
          <div
            key={row.label}
            className="grid grid-cols-[88px_1fr] gap-3 border-b border-border py-3 text-sm leading-6 sm:grid-cols-[104px_1fr]"
          >
            <dt className="break-keep text-foreground/55">{row.label}</dt>
            <dd className="break-keep text-foreground/80">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
