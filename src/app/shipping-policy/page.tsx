import type { Metadata } from "next";
import { SITE_CONFIG } from "@/constants/site";
import {
  RETURN_POLICY,
  SHIPPING_POLICY,
  SHIPPING_POLICY_EFFECTIVE_DATE,
  SHIPPING_POLICY_PATH,
} from "@/constants/policy";
import { formatPrice } from "@/data/shop";
import { getDisplayShippingRules } from "@/lib/checkout/config";
import { PolicyPage, type PolicySection } from "@/components/legal/PolicyPage";

export const metadata: Metadata = {
  title: "배송·교환·반품 안내",
  description:
    "파이커피로스터스 원두 상품의 배송, 배송비, 교환·반품, 청약철회 및 환불 안내입니다.",
  alternates: {
    canonical: `${SITE_CONFIG.url}${SHIPPING_POLICY_PATH}`,
  },
};

export default function ShippingPolicyPage() {
  const { shippingFee, freeShippingThreshold, remoteAreaFee } =
    getDisplayShippingRules();
  const won = (value: number) => `${formatPrice(value)}원`;
  const oneWayFee = won(RETURN_POLICY.oneWayFee);
  const roundTripFee = won(RETURN_POLICY.roundTripFee);

  const sections: PolicySection[] = [
    {
      title: "1. 배송 안내",
      items: [
        `배송 방법: ${SHIPPING_POLICY.method} (${SHIPPING_POLICY.courier})`,
        `배송 지역: ${SHIPPING_POLICY.region}`,
        `출고 기간: ${SHIPPING_POLICY.dispatchPeriod}`,
        SHIPPING_POLICY.businessDayNote,
        SHIPPING_POLICY.deliveryNote,
      ],
    },
    {
      title: "2. 배송비 및 무료배송 기준",
      items: [
        `기본 배송비: ${won(shippingFee)}`,
        freeShippingThreshold === null
          ? "무료배송 기준: 해당 없음"
          : `무료배송 기준: 상품 구매금액 ${won(freeShippingThreshold)} 이상 구매 시 기본 배송비 무료`,
        `제주 및 도서산간 지역: 추가 배송비 ${won(remoteAreaFee)}이 기본 배송비와 별도로 적용되며, 기본 배송비가 무료인 주문에도 적용됩니다.`,
        `예시: 일반 지역 상품금액 ${won(48_000)} → 배송비 ${won(shippingFee)} / 제주·도서산간 상품금액 ${won(48_000)} → 배송비 ${won(shippingFee + remoteAreaFee)} / 제주·도서산간 상품금액 ${won(56_000)} → 배송비 ${won(remoteAreaFee)}`,
        "배송비는 주문서에서 배송지 우편번호를 입력하면 결제 전에 최종 금액으로 확인할 수 있습니다.",
      ],
    },
    {
      title: "3. 교환·반품 신청 방법",
      items: [
        `신청 기간: ${RETURN_POLICY.requestPeriod}`,
        `접수 방법: 고객센터(${RETURN_POLICY.contactPhone})로 주문자명, 연락처, 주문 상품과 교환·반품 사유를 알려 주세요.`,
        "접수 후 안내에 따라 상품을 반품 주소로 보내 주시면 상품 확인 후 교환 또는 환불을 진행합니다.",
        "상품이 표시·광고 내용 또는 계약 내용과 다르게 제공된 경우에는 아래 5항의 기간이 적용됩니다.",
      ],
    },
    {
      title: "4. 교환·반품 배송비",
      items: [
        `단순변심에 의한 반품: 고객이 최초 배송비를 부담한 경우 반품 배송비 편도 ${oneWayFee}, 무료배송 주문의 전체 반품 등 판매자가 최초 배송비를 부담한 경우 왕복 ${roundTripFee}(최초 배송비 ${won(shippingFee)} + 반품 배송비 ${oneWayFee})을 고객이 부담합니다.`,
        freeShippingThreshold === null
          ? ""
          : `무료배송 주문의 일부 반품: 단순변심으로 일부 상품을 반품하여 남은 상품금액이 ${won(freeShippingThreshold)} 미만이 되는 경우, 반품 배송비 편도 ${oneWayFee} 외에 무료로 적용되었던 최초 배송비 ${won(shippingFee)}이 추가로 부담됩니다. 예를 들어 ${won(56_000)} 무료배송 주문에서 ${won(12_000)} 상품을 반품하면 남은 상품금액이 ${won(44_000)}이 되므로 반품 배송비 ${oneWayFee}과 최초 배송비 ${won(shippingFee)}이 발생합니다. 같은 배송비를 중복하여 청구하지 않습니다.`,
        "상품 불량, 오배송, 표시·광고 또는 계약 내용과 다른 상품이 제공된 경우: 교환·반품에 드는 배송비는 판매자가 부담하며, 위 단순변심 배송비 규정은 적용하지 않습니다.",
      ].filter(Boolean),
    },
    {
      title: "5. 청약철회 및 제한 사항",
      paragraphs: [
        "청약철회 등에 관하여 「전자상거래 등에서의 소비자보호에 관한 법률」 등 관련 법령이 이 안내보다 소비자에게 유리한 경우 관련 법령이 우선 적용됩니다.",
      ],
      items: [
        `소비자는 ${RETURN_POLICY.requestPeriod} 청약철회(교환·반품)를 신청할 수 있습니다.`,
        "상품이 표시·광고 내용 또는 계약 내용과 다르게 제공된 경우, 상품을 공급받은 날부터 3개월 이내, 그 사실을 안 날 또는 알 수 있었던 날부터 30일 이내에 청약철회할 수 있습니다.",
        "상품 불량, 오배송, 계약 내용과 다른 상품 제공에 따른 반품 비용은 판매자가 부담합니다.",
        "소비자의 책임 있는 사유로 상품이 멸실되거나 훼손된 경우, 소비자의 사용 또는 일부 소비로 상품의 가치가 현저히 감소한 경우 등 관련 법령에서 정한 사유에 해당하면 청약철회가 제한될 수 있습니다.",
        "상품 내용을 확인하기 위해 포장을 훼손한 경우에는 그것만을 이유로 청약철회를 제한하지 않습니다.",
        "주문에 맞춰 분쇄한 원두라는 이유만으로 교환·반품을 일률적으로 제한하지 않습니다.",
        "주문 제작 상품에 대한 청약철회 제한은 관련 법령상 요건을 갖추고, 그 사실을 주문 전에 별도로 고지하여 소비자의 동의를 받은 경우에만 적용됩니다.",
      ],
    },
    {
      title: "6. 환불 처리 안내",
      items: [
        `환불은 ${RETURN_POLICY.refundPeriod} 처리합니다.`,
        "카드 결제는 결제 취소 방식으로 환불되며, 판매자는 카드사에 지체 없이 결제 취소를 요청합니다. 취소 후 실제 환급 반영 시점은 카드사에 따라 달라질 수 있습니다.",
      ],
    },
    {
      title: "7. 고객센터 및 반품 주소",
      items: [
        `고객센터(교환·반품 접수): ${RETURN_POLICY.contactPhone}`,
        `사업자 연락처: ${SITE_CONFIG.contact.phone}`,
        `반품 주소: ${RETURN_POLICY.returnAddress}`,
        `상호: ${SITE_CONFIG.business.name} · 대표자: ${SITE_CONFIG.business.representative} · 사업자등록번호: ${SITE_CONFIG.business.registrationNumber} · 통신판매업 신고번호: ${SITE_CONFIG.business.mailOrderSalesNumber}`,
      ],
    },
  ];

  return (
    <PolicyPage
      eyebrow="SHIPPING & RETURNS"
      title="배송·교환·반품 안내"
      effectiveDate={SHIPPING_POLICY_EFFECTIVE_DATE}
      intro="파이커피로스터스 홈페이지에서 판매하는 모든 원두 상품의 배송, 교환·반품, 청약철회 및 환불 기준을 안내합니다."
      sections={sections}
    />
  );
}
