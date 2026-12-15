import { SITE_CONFIG } from "@/constants/site";
import {
  courierName,
  formatDateTime,
  formatWon,
  itemOptionText,
  trackingUrl,
  type OrderDetail,
} from "@/lib/orders/labels";

export type EmailKind =
  | "order_paid_admin"
  | "order_paid_customer"
  | "order_shipped"
  | "order_canceled";

const BRAND = "#0f3025";

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function siteUrl(path: string) {
  return `${SITE_CONFIG.url.replace(/\/$/, "")}${path}`;
}

function orderLink(order: OrderDetail) {
  return order.is_member_order
    ? siteUrl(`/account/orders/${encodeURIComponent(order.order_number)}`)
    : siteUrl("/order-lookup");
}

function rows(pairs: [string, string][]) {
  return pairs
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#6b6b6b;width:96px;vertical-align:top">${escapeHtml(label)}</td><td style="padding:6px 0;color:#1f1f1f">${value}</td></tr>`,
    )
    .join("");
}

function itemsTable(order: OrderDetail) {
  return order.items
    .map(
      (item) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escapeHtml(item.product_name)}<br><span style="color:#6b6b6b;font-size:13px">${escapeHtml(itemOptionText(item))} · ${item.quantity}개</span></td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${typeof item.line_total === "number" ? formatWon(item.line_total) : ""}</td></tr>`,
    )
    .join("");
}

function button(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">${escapeHtml(label)}</a>`;
}

function layout(title: string, body: string, isTest: boolean) {
  const business = SITE_CONFIG.business;
  return `<!doctype html><html lang="ko"><body style="margin:0;background:#f4f3ef;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;line-height:1.6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3ef;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden">
<tr><td style="background:${BRAND};padding:20px 28px;color:#ffffff;font-size:18px;font-weight:600;letter-spacing:0.02em">PI COFFEE ROASTERS</td></tr>
${isTest ? `<tr><td style="background:#fff4d6;color:#7a5200;padding:10px 28px;font-size:13px">테스트 주문입니다. 실제 결제·배송이 아닙니다.</td></tr>` : ""}
<tr><td style="padding:28px;font-size:15px;color:#1f1f1f">
<h1 style="margin:0 0 16px;font-size:20px;color:${BRAND}">${escapeHtml(title)}</h1>
${body}
</td></tr>
<tr><td style="padding:18px 28px;background:#faf9f6;color:#8a8a8a;font-size:12px">
${escapeHtml(business.name)} · 대표 ${escapeHtml(business.representative)} · 사업자등록번호 ${escapeHtml(business.registrationNumber)}<br>
${escapeHtml(business.address)} · 고객센터 ${escapeHtml(SITE_CONFIG.contact.phone)} · ${escapeHtml(SITE_CONFIG.contact.email)}<br>
본 메일은 발신 전용입니다. 문의는 고객센터로 연락해 주세요.
</td></tr></table></td></tr></table></body></html>`;
}

export function buildOrderEmail(kind: EmailKind, order: OrderDetail, isTest: boolean) {
  const testPrefix = isTest ? "[테스트] " : "";
  const amountRows: [string, string][] = [
    ["상품금액", formatWon(order.subtotal)],
    ["배송비", formatWon(order.shipping_fee)],
    ["결제금액", `<strong style="color:${BRAND}">${formatWon(order.total_amount)}</strong>`],
  ];
  const address = `(${escapeHtml(order.recipient.postal_code)}) ${escapeHtml(order.recipient.address_line1)} ${escapeHtml(order.recipient.address_line2 ?? "")}`;

  if (kind === "order_paid_admin") {
    const subject = `${testPrefix}[신규 주문] ${order.order_number} · ${formatWon(order.total_amount)}`;
    const html = layout(
      "신규 결제가 완료되었습니다",
      `<table role="presentation" width="100%" style="font-size:14px">${rows([
        ["주문번호", escapeHtml(order.order_number)],
        ["결제일시", escapeHtml(formatDateTime(order.payment?.approved_at ?? order.paid_at))],
        ["주문 구분", order.is_member_order ? "회원" : "비회원"],
        ["결제수단", escapeHtml(order.payment?.method ?? "-")],
      ])}</table>
<table role="presentation" width="100%" style="margin-top:12px;font-size:14px">${itemsTable(order)}</table>
<table role="presentation" width="100%" style="margin-top:8px;font-size:14px">${rows(amountRows)}</table>
<p style="margin:24px 0 0">${button(siteUrl(`/admin/orders/${encodeURIComponent(order.order_number)}`), "관리자 페이지에서 확인")}</p>`,
      isTest,
    );
    return { subject, html, text: `${subject}\n${siteUrl(`/admin/orders/${order.order_number}`)}` };
  }

  if (kind === "order_paid_customer") {
    const subject = `${testPrefix}[파이커피로스터스] 주문이 완료되었습니다`;
    const html = layout(
      "주문해 주셔서 감사합니다",
      `<p style="margin:0 0 16px">${escapeHtml(order.orderer.name)}님, 결제가 정상적으로 완료되었습니다. 로스팅과 포장을 마치면 배송 시작 안내를 보내드리겠습니다.</p>
<table role="presentation" width="100%" style="font-size:14px">${rows([
        ["주문번호", escapeHtml(order.order_number)],
        ["주문일시", escapeHtml(formatDateTime(order.created_at))],
      ])}</table>
<table role="presentation" width="100%" style="margin-top:12px;font-size:14px">${itemsTable(order)}</table>
<table role="presentation" width="100%" style="margin-top:8px;font-size:14px">${rows(amountRows)}</table>
<table role="presentation" width="100%" style="margin-top:12px;font-size:14px">${rows([
        ["받는 분", escapeHtml(order.recipient.name)],
        ["배송지", address],
      ])}</table>
<p style="margin:24px 0 0">${button(orderLink(order), order.is_member_order ? "주문내역 보기" : "비회원 주문 조회")}</p>
${order.is_member_order ? "" : `<p style="margin:12px 0 0;font-size:13px;color:#6b6b6b">비회원 주문 조회 시 주문번호와 주문자 휴대폰 번호가 필요합니다.</p>`}`,
      isTest,
    );
    return { subject, html, text: `${subject}\n주문번호: ${order.order_number}\n결제금액: ${formatWon(order.total_amount)}\n${orderLink(order)}` };
  }

  if (kind === "order_shipped") {
    const tracking = order.tracking_number ?? "";
    const url = tracking ? trackingUrl(order.courier, tracking) : null;
    const subject = `${testPrefix}[파이커피로스터스] 주문하신 상품이 발송되었습니다`;
    const html = layout(
      "상품이 발송되었습니다",
      `<p style="margin:0 0 16px">${escapeHtml(order.orderer.name)}님, 주문하신 원두를 정성껏 포장해 발송했습니다.</p>
<table role="presentation" width="100%" style="font-size:14px">${rows([
        ["주문번호", escapeHtml(order.order_number)],
        ["택배사", escapeHtml(courierName(order.courier))],
        ["송장번호", `<strong>${escapeHtml(tracking)}</strong>`],
        ["받는 분", escapeHtml(order.recipient.name)],
      ])}</table>
<table role="presentation" width="100%" style="margin-top:12px;font-size:14px">${itemsTable(order)}</table>
<p style="margin:24px 0 0">${url ? button(url, "배송 조회") : ""} </p>
<p style="margin:12px 0 0"><a href="${escapeHtml(orderLink(order))}" style="color:${BRAND};font-size:14px">주문 상세 보기</a></p>`,
      isTest,
    );
    return { subject, html, text: `${subject}\n주문번호: ${order.order_number}\n${courierName(order.courier)} ${tracking}\n${url ?? ""}` };
  }

  const subject = `${testPrefix}[파이커피로스터스] 주문이 취소되었습니다`;
  const html = layout(
    "주문 취소가 완료되었습니다",
    `<p style="margin:0 0 16px">${escapeHtml(order.orderer.name)}님, 요청하신 주문의 결제가 취소되었습니다.</p>
<table role="presentation" width="100%" style="font-size:14px">${rows([
      ["주문번호", escapeHtml(order.order_number)],
      ["취소 금액", `<strong style="color:${BRAND}">${formatWon(order.total_amount)}</strong>`],
      ["결제수단", escapeHtml(order.payment?.method ?? "-")],
    ])}</table>
<p style="margin:16px 0 0;font-size:13px;color:#6b6b6b">카드 결제는 카드사 사정에 따라 취소 반영까지 영업일 기준 3~4일이 걸릴 수 있습니다.</p>
<p style="margin:24px 0 0">${button(orderLink(order), "주문 상세 보기")}</p>`,
    isTest,
  );
  return { subject, html, text: `${subject}\n주문번호: ${order.order_number}\n취소 금액: ${formatWon(order.total_amount)}` };
}
