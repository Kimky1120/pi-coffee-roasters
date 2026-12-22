import type { Metadata } from "next";
import { SITE_CONFIG } from "@/constants/site";
import { PolicyPage, type PolicySection } from "@/components/legal/PolicyPage";

export const metadata: Metadata = {
  title: "개인정보 처리방침 (2026년 8월 16일 시행본)",
  robots: { index: false, follow: false },
};

const SECTIONS: PolicySection[] = [
  {
    title: "1. 수집하는 개인정보",
    items: [
      "이메일 가입 필수: 이메일, 비밀번호, 성명, 닉네임, 휴대폰 번호",
      "간편 가입 필수: 제공 사업자 이용자 식별값, 성명, 닉네임, 휴대폰 번호",
      "선택: 생년월일, 마케팅 정보 수신 동의 여부",
      "간편 가입 시: 네이버·카카오 이용자 식별값과 회원이 제공에 동의한 이메일, 성명, 휴대폰 번호, 닉네임, 생년월일 중 제공 가능한 정보",
      "주문 기능 이용 시: 주문자·수령인 정보, 배송지, 결제 및 주문 기록",
    ],
  },
  {
    title: "2. 이용 목적",
    items: [
      "회원 가입과 로그인, 본인 확인 및 계정 관리",
      "주문 접수, 결제 확인, 배송과 고객 문의 처리",
      "서비스 안정성 확보와 부정 이용 방지",
      "동의한 회원에 한한 할인·신상품 등 마케팅 정보 안내",
    ],
  },
  {
    title: "3. 보유 기간",
    paragraphs: [
      "회원 정보는 회원 탈퇴 시까지 보유하고 지체 없이 삭제합니다. 다만 관계 법령에 따라 보존할 의무가 있는 주문·결제·소비자 상담 기록은 해당 법정 기간 동안 분리 보관합니다. 마케팅 정보는 동의 철회 시까지 이용합니다.",
    ],
  },
  {
    title: "4. 처리 위탁",
    items: [
      "Supabase: 회원 인증과 회원 데이터 보관",
      "Vercel: 홈페이지 제공과 서버 운영",
      "토스페이먼츠: 온라인 결제 처리(결제 기능 활성화 후)",
    ],
  },
  {
    title: "5. 개인정보의 제3자 제공",
    paragraphs: [
      "회사는 이용자의 동의가 있거나 법령에서 허용하는 경우를 제외하고 개인정보를 제3자에게 제공하지 않습니다.",
    ],
  },
  {
    title: "6. 이용자의 권리",
    paragraphs: [
      "이용자는 자신의 개인정보를 조회·정정하거나 처리정지, 동의 철회 및 회원 탈퇴를 요청할 수 있습니다. 마케팅 수신 동의는 마이페이지에서 언제든 변경할 수 있습니다.",
    ],
  },
  {
    title: "7. 안전성 확보 조치",
    paragraphs: [
      "비밀번호는 인증 서비스에서 암호화해 관리하며, 접근 권한을 제한하고 전송 구간을 암호화하는 등 개인정보 보호를 위한 조치를 적용합니다.",
    ],
  },
  {
    title: "8. 개인정보 보호 문의",
    paragraphs: [
      `개인정보 관련 문의와 권리 행사는 ${SITE_CONFIG.contact.email} 또는 ${SITE_CONFIG.contact.phone}로 접수할 수 있습니다.`,
    ],
  },
  {
    title: "9. 방침 변경",
    paragraphs: [
      "처리방침이 변경되면 시행 전에 홈페이지를 통해 안내합니다. 온라인 주문 기능이 정식으로 열릴 때 주문·결제·배송에 관한 처리 항목을 실제 운영 기준에 맞춰 갱신합니다.",
    ],
  },
];

export default function PrivacyArchive20260816Page() {
  return (
    <PolicyPage
      eyebrow="PRIVACY POLICY"
      title="개인정보 처리방침"
      effectiveDate="2026. 08. 16."
      intro="파이커피로스터스는 필요한 정보만 수집하고 회원의 개인정보를 안전하게 관리합니다."
      sections={SECTIONS}
    />
  );
}
