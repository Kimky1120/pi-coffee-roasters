import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { COFFEE_BEANS } from "@/data/coffee";
import { PurchaseOptions } from "@/components/shop/PurchaseOptions";
import { KakaoChannelFloat } from "@/components/shop/KakaoChannelFloat";
import { SITE_CONFIG } from "@/constants/site";
import { ShippingPolicySummary } from "@/components/shop/ShippingPolicySummary";
import { getDisplayShippingRules } from "@/lib/checkout/config";
import { ProductInfoNotice } from "@/components/shop/ProductInfoNotice";
import { PRODUCT_INFO } from "@/data/product-info";
import { PRODUCT_PRICES, type ProductWeight } from "@/data/shop";

/**
 * 상품별로 노출할 상세 이미지 번호 (/images/detail/detail-NN.png). 원본 파일은 유지한다.
 *
 * 렌더링에서 제외한 이미지와 사유:
 * - 01, 10: 판매하지 않는 003_DAISY가 표기된 포장 사진 포함
 * - 03, 04, 05: 상품별 맛 지표가 홈페이지 맛 그래프와 다르고, 세 상품 설명이 모든 상품에 함께 노출됨
 * - 06, 09: 현재 정책과 다른 분쇄 원두 반품 불가·불량 반품비 고객 부담·이전 고객센터 번호 문구
 * - 11: 잘못된 제품명·내용량·주소가 적힌 표시사항
 *
 * 02(브랜드 소개), 07(매장·로스팅), 08(추출 가이드)은 특정 상품을 설명하지 않는 공통 이미지다.
 */
const COMMON_DETAIL_IMAGES = [2, 7, 8];
const DETAIL_IMAGES_BY_PRODUCT: Record<string, number[]> = {
  "pi-ting": COMMON_DETAIL_IMAGES,
  "bottom-up": COMMON_DETAIL_IMAGES,
  decaf: COMMON_DETAIL_IMAGES,
};

function getDetailImages(slug: string) {
  return (DETAIL_IMAGES_BY_PRODUCT[slug] ?? []).map((number) => ({
    number,
    src: `/images/detail/detail-${String(number).padStart(2, "0")}.png`,
  }));
}

export function generateStaticParams() {
  return COFFEE_BEANS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const bean = COFFEE_BEANS.find((item) => item.slug === slug);

  if (!bean) return {};

  return {
    title: `${bean.name} 원두`,
    description: `${bean.name} 원두와 파이커피로스터스의 커피 이야기를 소개합니다.`,
    alternates: {
      canonical: `${SITE_CONFIG.url}/coffee/${bean.slug}`,
    },
    openGraph: {
      type: "website",
      locale: SITE_CONFIG.locale,
      url: `${SITE_CONFIG.url}/coffee/${bean.slug}`,
      siteName: SITE_CONFIG.name,
      title: `${bean.name} 원두 | ${SITE_CONFIG.name}`,
      description: `${bean.name} 원두와 파이커피로스터스의 커피 이야기를 소개합니다.`,
    },
  };
}

export default async function CoffeeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const bean = COFFEE_BEANS.find((item) => item.slug === slug);

  if (!bean) notFound();

  const shippingRules = getDisplayShippingRules();
  const productInfo = PRODUCT_INFO[bean.slug];
  const weights = Object.keys(PRODUCT_PRICES[bean.slug] ?? {}) as ProductWeight[];
  const detailImages = getDetailImages(bean.slug);

  return (
    <main className="min-h-screen bg-[#f4f4f4] pt-14 sm:pt-16">
      <div className="sticky top-14 z-20 border-b border-black/10 bg-[#f4f4f4]/90 backdrop-blur-md sm:top-16">
        <div className="mx-auto flex max-w-[860px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link
            href="/#our-coffee"
            className="inline-flex items-center gap-2 font-sans text-xs tracking-[0.12em] text-foreground/70 transition-colors hover:text-primary"
          >
            <ArrowLeft aria-hidden size={16} />
            OUR COFFEE
          </Link>
          <span className="font-display text-lg text-primary sm:text-xl">
            {bean.name}
          </span>
        </div>
      </div>

      <article className="mx-auto w-full max-w-[860px] bg-[#f4f4f4]">
        <PurchaseOptions
          productName={bean.name}
          productSlug={bean.slug}
          productImage={bean.image}
          shippingFee={shippingRules.shippingFee}
          freeShippingThreshold={shippingRules.freeShippingThreshold}
          remoteAreaFee={shippingRules.remoteAreaFee}
        />
        <section
          aria-labelledby="product-description-title"
          className="border-b border-black/10 bg-background px-5 py-10 sm:px-8 sm:py-14"
        >
          <span className="font-sans text-xs tracking-[0.2em] text-primary/50">
            ABOUT THIS COFFEE
          </span>
          <h2
            id="product-description-title"
            className="mt-3 font-display text-3xl font-medium tracking-tight text-primary sm:text-4xl"
          >
            상품 설명
          </h2>
          <p className="mt-5 break-keep text-base leading-8 text-foreground/75">
            {bean.description}
          </p>
          <dl className="mt-6 grid gap-x-8 gap-y-3 text-sm leading-6 sm:grid-cols-3">
            <div>
              <dt className="text-foreground/50">컵노트</dt>
              <dd className="mt-1 text-foreground/80">
                {bean.tastingNotes.join(", ")}
              </dd>
            </div>
            <div>
              <dt className="text-foreground/50">로스팅</dt>
              <dd className="mt-1 text-foreground/80">{bean.roastLevel}</dd>
            </div>
            <div>
              <dt className="text-foreground/50">추천 추출</dt>
              <dd className="mt-1 text-foreground/80">
                {bean.recommendedBrewing.join(", ")}
              </dd>
            </div>
          </dl>
        </section>
        {detailImages.map(({ number, src }, index) => (
          <Image
            key={src}
            src={src}
            alt={`파이커피로스터스 원두 상세 이미지 ${number}`}
            width={1720}
            height={5160}
            sizes="(min-width: 1720px) 1720px, 100vw"
            loading={index === 0 ? "eager" : "lazy"}
            className="block h-auto w-full"
          />
        ))}
        {productInfo && (
          <ProductInfoNotice info={productInfo} weights={weights} />
        )}
        <ShippingPolicySummary
          shippingFee={shippingRules.shippingFee}
          freeShippingThreshold={shippingRules.freeShippingThreshold}
          remoteAreaFee={shippingRules.remoteAreaFee}
        />
      </article>
      <KakaoChannelFloat href={SITE_CONFIG.kakaoChatUrl} />
    </main>
  );
}
