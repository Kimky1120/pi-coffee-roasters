/**
 * 상품정보제공고시(가공식품) 중 사업자가 확정한 상품별 정보.
 * 확인되지 않은 항목(법적 제품명, 영양성분, 유전자변형식품 해당 여부, 소비자 안전 주의사항 등)은
 * 임의로 추가하지 않는다. 판매 상품 slug마다 하나씩 정의한다.
 */
export type OriginRatio = {
  origin: string;
  /** 배합 비율(%) — 상품별 합계 100 */
  percent: number;
};

export type ProductInfo = {
  productName: string;
  origins: OriginRatio[];
};

export const PRODUCT_INFO: Record<string, ProductInfo> = {
  "pi-ting": {
    productName: "PI.TING",
    origins: [
      { origin: "에티오피아", percent: 60 },
      { origin: "브라질", percent: 27 },
      { origin: "인도네시아", percent: 13 },
    ],
  },
  "bottom-up": {
    productName: "Bottom Up",
    origins: [
      { origin: "브라질", percent: 60 },
      { origin: "콜롬비아", percent: 25 },
      { origin: "인도", percent: 15 },
    ],
  },
  decaf: {
    productName: "DECAF",
    origins: [{ origin: "콜롬비아", percent: 100 }],
  },
};

/** 세 상품 공통 표시사항 (사업자 확정 정보) */
export const COMMON_PRODUCT_INFO = {
  foodType: "볶은커피",
  manufactureDate: "제품 뒷면에 표기",
  shelfLife: "제조일로부터 6개월",
  storage: "직사광선을 피해 건냉한 곳에 밀폐 보관",
} as const;
