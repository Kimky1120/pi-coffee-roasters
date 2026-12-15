import type { Metadata } from "next";
import { SITE_CONFIG } from "@/constants/site";
import {
  getPolicyBackLink,
  PolicyPage,
  type PolicySection,
} from "@/components/legal/PolicyPage";

export const metadata: Metadata = {
  title: "이용약관",
  robots: { index: false, follow: false },
};

const SECTIONS: PolicySection[] = [
  {
    title: "1. 약관의 목적",
    paragraphs: [
      "이 약관은 파이커피로스터스가 운영하는 홈페이지에서 제공하는 회원 및 온라인 주문 관련 서비스의 이용 조건과 절차를 정하는 것을 목적으로 합니다.",
    ],
  },
  {
    title: "2. 회원가입과 계정 관리",
    items: [
      "이용자는 이메일 또는 제공되는 간편 로그인 방식으로 회원가입할 수 있습니다.",
      "회원은 가입 정보가 정확하도록 관리하고, 계정과 비밀번호를 다른 사람에게 공유하지 않아야 합니다.",
      "허위 정보 입력, 타인 정보 도용 또는 서비스 운영을 방해하는 이용은 제한될 수 있습니다.",
    ],
  },
  {
    title: "3. 서비스 제공",
    paragraphs: [
      "회사는 원두 및 매장 정보, 회원 정보 관리, 장바구니와 온라인 주문·결제 서비스를 제공합니다. 온라인 주문은 회원과 비회원 모두 이용할 수 있습니다.",
    ],
  },
  {
    title: "4. 주문·결제·배송",
    items: [
      "상품 가격, 배송비(제주·도서산간 추가 배송비 포함), 무료배송 기준은 주문 화면에 표시된 내용을 따릅니다.",
      "주문은 결제가 정상 승인된 때 성립하며, 품절이나 가격 오류 등 부득이한 사유가 있으면 고객에게 안내 후 취소 또는 환불할 수 있습니다.",
      "배송 방법, 배송비, 출고 기간과 교환·반품 조건은 배송·교환·반품 안내(/shipping-policy)에 따릅니다.",
    ],
  },
  {
    title: "5. 청약철회와 환불",
    paragraphs: [
      "교환·반품·환불은 「전자상거래 등에서의 소비자보호에 관한 법률」 등 관련 법령과 배송·교환·반품 안내(/shipping-policy)에 따라 처리하며, 관련 법령이 소비자에게 더 유리한 경우 관련 법령이 우선합니다.",
      "소비자는 상품 수령 후 7일 이내에 청약철회를 신청할 수 있습니다. 상품이 표시·광고 내용 또는 계약 내용과 다르게 제공된 경우에는 공급받은 날부터 3개월 이내, 그 사실을 안 날 또는 알 수 있었던 날부터 30일 이내에 청약철회할 수 있으며, 이 경우 반품 비용은 회사가 부담합니다.",
      "소비자의 책임 있는 사유로 상품이 훼손되거나 사용 또는 일부 소비로 상품의 가치가 현저히 감소한 경우 등 관련 법령에서 정한 사유에 해당하면 청약철회가 제한될 수 있습니다. 다만 상품 내용을 확인하기 위한 포장 훼손만으로는 청약철회를 제한하지 않습니다.",
      "환불은 반환된 상품을 수령한 날부터 3영업일 이내에 처리하며, 카드 결제는 카드사에 지체 없이 결제 취소를 요청합니다. 카드 결제 취소 후 실제 환급 반영 시점은 카드사에 따라 달라질 수 있습니다.",
    ],
  },
  {
    title: "6. 회원 탈퇴",
    paragraphs: [
      "회원은 마이페이지에서 탈퇴를 요청할 수 있습니다. 관계 법령에 따라 보관해야 하는 거래 기록을 제외한 회원 정보는 탈퇴 처리 후 삭제됩니다.",
    ],
  },
  {
    title: "7. 책임과 분쟁 해결",
    paragraphs: [
      "회사는 안정적인 서비스 제공을 위해 노력하며, 분쟁이 발생하면 상호 협의를 우선합니다. 해결되지 않는 사항은 대한민국 관련 법령과 관할 법원의 절차를 따릅니다.",
    ],
  },
  {
    title: "8. 문의",
    paragraphs: [
      `이용약관 관련 문의: ${SITE_CONFIG.contact.email} · 사업자 연락처 ${SITE_CONFIG.contact.phone}`,
      `주문·교환·반품 문의: 고객센터 ${SITE_CONFIG.business.customerServicePhone}`,
    ],
  },
];

export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const back = getPolicyBackLink((await searchParams).from);

  return (
    <PolicyPage
      eyebrow="TERMS OF SERVICE"
      title="이용약관"
      effectiveDate="2026. 08. 16."
      intro="파이커피로스터스 회원 서비스를 이용하기 전에 아래 내용을 확인해 주세요."
      sections={SECTIONS}
      backHref={back.href}
      backLabel={back.label}
    />
  );
}
