import { SITE_CONFIG } from "@/constants/site";
import { COMMON_PRODUCT_INFO, type ProductInfo } from "@/data/product-info";
import type { ProductWeight } from "@/data/shop";

/**
 * 상품정보제공고시 (HTML 텍스트). 상품별 정보와 공통 정보를 함께 표시한다.
 * 내용량은 실제 판매 옵션(PRODUCT_PRICES)에서 전달받는다.
 */
export function ProductInfoNotice({
  info,
  weights,
}: {
  info: ProductInfo;
  weights: ProductWeight[];
}) {
  const rows = [
    { label: "제품명", value: info.productName },
    { label: "식품의 유형", value: COMMON_PRODUCT_INFO.foodType },
    {
      label: "원재료 및 원산지 (배합 비율)",
      value: info.origins
        .map(({ origin, percent }) => `${origin} ${percent}%`)
        .join(", "),
    },
    { label: "내용량", value: weights.join(" / ") },
    { label: "제조원", value: SITE_CONFIG.business.name },
    { label: "제조원 주소", value: SITE_CONFIG.business.address },
    { label: "제조연월일", value: COMMON_PRODUCT_INFO.manufactureDate },
    { label: "소비기한", value: COMMON_PRODUCT_INFO.shelfLife },
    { label: "보관 방법", value: COMMON_PRODUCT_INFO.storage },
    {
      label: "식품제조·가공업 영업등록번호",
      value: SITE_CONFIG.business.foodManufacturingRegistrationNumber,
    },
    {
      label: "소비자 상담 전화번호",
      value: SITE_CONFIG.business.customerServicePhone,
      href: `tel:${SITE_CONFIG.business.customerServicePhone}`,
    },
  ];

  return (
    <section
      aria-labelledby="product-info-notice-title"
      className="border-t border-black/10 bg-background px-5 py-10 sm:px-8 sm:py-14"
    >
      <span className="font-sans text-xs tracking-[0.2em] text-primary/50">
        PRODUCT INFORMATION
      </span>
      <h2
        id="product-info-notice-title"
        className="mt-3 font-display text-3xl font-medium tracking-tight text-primary sm:text-4xl"
      >
        상품정보제공고시
      </h2>

      <dl className="mt-8 border-t border-border">
        {rows.map((row) => (
          <div
            key={row.label}
            className="grid grid-cols-[112px_1fr] gap-3 border-b border-border py-3 text-sm leading-6 sm:grid-cols-[200px_1fr] sm:gap-6"
          >
            <dt className="break-keep text-foreground/55">{row.label}</dt>
            <dd className="break-keep text-foreground/80">
              {row.href ? (
                <a
                  href={row.href}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {row.value}
                </a>
              ) : (
                row.value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
