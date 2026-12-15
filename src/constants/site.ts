/**
 * 실제 도메인이 확정되면 NEXT_PUBLIC_SITE_URL 환경변수로 덮어쓴다.
 */
const DEFAULT_SITE_URL = "https://www.pi-coffeeroasters.com";
const configuredSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? DEFAULT_SITE_URL;
const DEFAULT_KAKAO_CHANNEL_URL = "https://pf.kakao.com/_uEIiX";
const kakaoChatUrl =
  process.env.NEXT_PUBLIC_KAKAO_CHAT_URL?.trim() || DEFAULT_KAKAO_CHANNEL_URL;

const CUSTOMER_SERVICE_PHONE = "041-551-8871";
const BUSINESS_ADDRESS =
  "충남 천안시 동남구 천호지길 29 2동 지하1층(안서동)";

const SITE_URL = (() => {
  const url = new URL(configuredSiteUrl);

  if (
    url.hostname === "pi-coffeeroasters.com" ||
    url.hostname === "www.pi-coffeeroasters.com"
  ) {
    url.protocol = "https:";
    url.hostname = "www.pi-coffeeroasters.com";
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
  }

  return url.toString().replace(/\/$/, "");
})();

export const SITE_CONFIG = {
  name: "파이커피로스터스",
  alternateName: "PI Coffee Roasters",
  shortName: "파이커피",
  homeTitle: "파이커피로스터스 | 천안 안서동 스페셜티 커피 로스터리",
  slogan: "오래 기억되는 커피를 만듭니다.",
  description:
    "천안 안서동 파이커피로스터스. 산지와 품종의 개성을 살린 스페셜티 원두를 로스팅하고 카페·매장에 납품합니다.",
  philosophy: [
    "우리는 원두의 개성을 과장하지 않고, 산지와 품종이 가진 본연의 특성을 균형 있게 표현하는 로스팅을 지향합니다.",
    "한 잔의 커피가 특별한 이벤트가 아니라 일상의 좋은 순간이 되기를 바랍니다.",
  ],
  keywords: [
    "파이커피",
    "파이커피로스터스",
    "PI Coffee Roasters",
    "천안 파이커피",
    "천안 안서동 카페",
    "천안 스페셜티 커피",
    "스페셜티 커피",
    "커피 로스터리",
    "원두 납품",
    "카페 창업 원두",
  ],
  locale: "ko_KR",
  url: SITE_URL,
  kakaoChatUrl,
  business: {
    name: "파이커피로스터스",
    representative: "김준태 외 2명",
    registrationNumber: "742-61-00712",
    mailOrderSalesNumber: "제2026-충남천안-2082호",
    /** 식품접객업(일반음식점) 영업신고 — 매장 운영 관련. 제조업 등록번호와 구분한다. */
    foodBusinessReportNumber: "제2014-0450542호",
    foodBusinessType: "식품접객업",
    foodBusinessForm: "일반음식점",
    /**
     * 식품제조·가공업 영업등록번호 — 원두(볶은커피) 제조 관련.
     * 등록증의 소재지는 도로명주소 변경 전 표기(27번지)이며, 홈페이지는 사업자등록증의
     * 현재 주소(29)를 사용한다. 등록증 주소 변경 신고는 별도 행정 업무로 남긴다.
     */
    foodManufacturingRegistrationNumber: "제2025-0683110호",
    address: BUSINESS_ADDRESS,
    customerServicePhone: CUSTOMER_SERVICE_PHONE,
  },
  privacyOfficer: {
    name: "김준태",
    position: "대표",
    phone: CUSTOMER_SERVICE_PHONE,
  },
  businessAddress: {
    streetAddress: "천호지길 29 2동 지하1층(안서동)",
    addressLocality: "천안시 동남구",
    addressRegion: "충청남도",
    addressCountry: "KR",
  },
  openingHours: {
    days: [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ],
    opens: "09:00",
    closes: "21:00",
  },
  contact: {
    address: BUSINESS_ADDRESS,
    hours: "매일 09:00–21:00 · 라스트오더 20:50",
    phone: "0507-1418-8916",
    email: "picoffeeroasters@naver.com",
    instagramUrl:
      "https://www.instagram.com/picoffee.roasters?igsh=MW94Z3kzc3g2Z3R5bg==",
    naverMapUrl: "https://naver.me/I55pLmk8",
    googleMapUrl: "",
  } as Record<
    | "address"
    | "hours"
    | "phone"
    | "email"
    | "instagramUrl"
    | "naverMapUrl"
    | "googleMapUrl",
    string
  >,
  locations: [
    {
      label: "1호점",
      name: "파이커피",
      naverMapUrl: "https://naver.me/xcntanJv",
    },
    {
      label: "2호점",
      name: "파이커피로스터스",
      naverMapUrl: "https://naver.me/I55pLmk8",
    },
  ],
} as const;
