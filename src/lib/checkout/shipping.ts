/**
 * 배송비 계산 (브라우저·서버 공용 순수 함수).
 * 장바구니·주문서 화면과 서버 주문 금액 검증이 같은 함수를 사용해 금액이 어긋나지 않게 한다.
 */
export type ShippingRules = {
  shippingFee: number;
  freeShippingThreshold: number | null;
  /** 제주·도서산간 추가 배송비 (무료배송 주문에도 별도 적용) */
  remoteAreaFee: number;
};

export type ShippingBreakdown = {
  baseShippingFee: number;
  remoteAreaFee: number;
  shippingFee: number;
};

/**
 * 제주특별자치도 판별: 국가기초구역번호(5자리 우편번호)의 앞 2자리 "63"은
 * 제주특별자치도에 배정된 번호이다.
 */
const JEJU_POSTAL_PREFIX = "63";

/**
 * 제주 외 도서산간 우편번호 목록.
 * 택배사(CJ대한통운)의 공식 도서산간 우편번호 자료를 받기 전까지 비워 둔다.
 * 임의의 우편번호 범위를 추가하지 않는다.
 */
const OTHER_REMOTE_AREA_POSTAL_CODES: ReadonlySet<string> = new Set<string>();

/** 숫자만 남겨 5자리 우편번호면 반환, 아니면 null */
export function normalizePostalCode(value: string): string | null {
  const digits = value.replace(/[\s-]/g, "");
  return /^\d{5}$/.test(digits) ? digits : null;
}

export function isRemoteAreaPostalCode(postalCode: string | null | undefined) {
  const normalized = postalCode ? normalizePostalCode(postalCode) : null;
  if (!normalized) return false;

  return (
    normalized.startsWith(JEJU_POSTAL_PREFIX) ||
    OTHER_REMOTE_AREA_POSTAL_CODES.has(normalized)
  );
}

export function calculateShipping(
  subtotal: number,
  rules: ShippingRules,
  postalCode?: string | null,
): ShippingBreakdown {
  const qualifiesForFreeShipping =
    rules.freeShippingThreshold !== null &&
    subtotal >= rules.freeShippingThreshold;
  const baseShippingFee = qualifiesForFreeShipping ? 0 : rules.shippingFee;
  const remoteAreaFee = isRemoteAreaPostalCode(postalCode)
    ? rules.remoteAreaFee
    : 0;

  return {
    baseShippingFee,
    remoteAreaFee,
    shippingFee: baseShippingFee + remoteAreaFee,
  };
}
