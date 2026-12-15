import { SITE_CONFIG } from "@/constants/site";

/**
 * 사업자가 확정한 배송·교환·반품·환불 정책.
 * 배송비·무료배송 기준·제주 추가 배송비의 실제 계산 값은 서버 설정(getDisplayShippingRules)을 따르며,
 * 아래 기본값은 환경변수가 없을 때 사용하는 확정 정책 값이다.
 */
export const DEFAULT_SHIPPING_FEE_KRW = 3_000;
export const DEFAULT_FREE_SHIPPING_THRESHOLD_KRW = 50_000;
export const DEFAULT_REMOTE_AREA_FEE_KRW = 3_000;

export const SHIPPING_POLICY_PATH = "/shipping-policy";

/** 배송·교환·반품 안내 게시 예정일. 실제 게시·시행일이 다르면 이 값만 수정한다. */
export const SHIPPING_POLICY_EFFECTIVE_DATE = "2026. 12. 10.";

export const SHIPPING_POLICY = {
  method: "택배",
  courier: "CJ대한통운",
  region: "전국 (제주 및 도서산간 포함)",
  dispatchPeriod: "결제 완료 후 1~3영업일 이내 출고",
  businessDayNote: "주말 및 공휴일은 영업일에서 제외됩니다.",
  deliveryNote:
    "출고 기간은 상품이 발송되는 기간이며, 실제 도착일은 택배사 사정과 지역에 따라 달라질 수 있습니다.",
} as const;

export const RETURN_POLICY = {
  requestPeriod: "상품 수령 후 7일 이내",
  oneWayFee: 3_000,
  roundTripFee: 6_000,
  contactPhone: SITE_CONFIG.business.customerServicePhone,
  returnAddress: SITE_CONFIG.business.address,
  refundPeriod: "반환된 상품을 수령한 날부터 3영업일 이내",
} as const;
