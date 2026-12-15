export type OrderItem = {
  product_slug?: string;
  product_name: string;
  weight: string;
  grind: string;
  unit_price?: number;
  quantity: number;
  line_total?: number;
};

export type FulfillmentStatus = "unfulfilled" | "preparing" | "shipped" | "delivered";

export type OrderSummary = {
  order_number: string;
  created_at: string;
  status: string;
  payment_status: string;
  fulfillment_status: FulfillmentStatus;
  courier: string;
  tracking_number: string | null;
  total_amount: number;
  items: OrderItem[];
};

export type OrderDetail = {
  order_number: string;
  created_at: string;
  paid_at: string | null;
  status: string;
  payment_status: string;
  fulfillment_status: FulfillmentStatus;
  courier: string;
  tracking_number: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  subtotal: number;
  shipping_fee: number;
  total_amount: number;
  is_member_order: boolean;
  orderer: { name: string; email: string; phone: string };
  recipient: {
    name: string;
    phone: string;
    postal_code: string;
    address_line1: string;
    address_line2: string | null;
    delivery_memo: string | null;
  };
  items: OrderItem[];
  payment: {
    method: string | null;
    status: string;
    approved_at: string | null;
    receipt_url: string | null;
    toss_status?: string | null;
    amount?: number;
    failure_code?: string | null;
    failure_message?: string | null;
    confirmation_attempts?: number;
  } | null;
  cancel_request?: {
    status: "requested" | "rejected" | "completed";
    created_at: string;
    resolved_at: string | null;
    admin_note: string | null;
  } | null;
  cancel_in_progress?: boolean;
  staff: {
    is_test: boolean;
    expired_at?: string | null;
    cancel_requests?: {
      requester: "member" | "guest";
      reason: string;
      status: string;
      admin_note: string | null;
      created_at: string;
      resolved_at: string | null;
    }[];
    cancellations?: {
      id: string;
      amount: number;
      reason: string;
      status: "pending" | "completed" | "failed";
      toss_status: string | null;
      error_code: string | null;
      error_message: string | null;
      created_at: string;
      completed_at: string | null;
    }[];
    fulfillment_updated_at: string | null;
    events: {
      from_status: string;
      to_status: string;
      tracking_number: string | null;
      actor_role: string;
      created_at: string;
    }[];
  } | null;
  viewer_role?: "staff" | "admin";
};

export type AdminOrderRow = {
  order_number: string;
  created_at: string;
  orderer_name: string;
  recipient_name: string;
  total_amount: number;
  status: string;
  payment_status: string;
  fulfillment_status: FulfillmentStatus;
  tracking_number: string | null;
  is_test: boolean;
  is_member_order: boolean;
  cancel_requested?: boolean;
  expired?: boolean;
  items: OrderItem[];
};

export const FULFILLMENT_STEPS: FulfillmentStatus[] = [
  "unfulfilled",
  "preparing",
  "shipped",
  "delivered",
];

const PAYMENT_LABELS: Record<string, string> = {
  pending: "결제대기",
  confirming: "결제확인중",
  awaiting_deposit: "입금대기",
  paid: "결제완료",
  failed: "결제실패",
  canceled: "결제취소",
  partially_refunded: "부분환불",
  refunded: "환불완료",
};

const FULFILLMENT_LABELS: Record<FulfillmentStatus, string> = {
  unfulfilled: "주문접수",
  preparing: "상품준비중",
  shipped: "배송중",
  delivered: "배송완료",
};

const COURIERS: Record<string, { name: string; trackingUrl: (no: string) => string }> = {
  cj: {
    name: "CJ대한통운",
    trackingUrl: (no) =>
      `https://trace.cjlogistics.com/next/tracking.html?wblNo=${encodeURIComponent(no)}`,
  },
};

export function paymentLabel(status: string) {
  return PAYMENT_LABELS[status] ?? status;
}

export function isShippable(order: { status: string; payment_status: string }) {
  return (
    ["paid", "partially_refunded"].includes(order.payment_status) &&
    ["paid", "partially_refunded"].includes(order.status)
  );
}

/** Customer-facing delivery label; "-" while the order cannot ship. */
export function fulfillmentLabel(order: {
  status: string;
  payment_status: string;
  fulfillment_status: FulfillmentStatus;
}) {
  if (!isShippable(order) && order.fulfillment_status === "unfulfilled") return "-";
  return FULFILLMENT_LABELS[order.fulfillment_status] ?? order.fulfillment_status;
}

export function fulfillmentStepLabel(status: string) {
  return FULFILLMENT_LABELS[status as FulfillmentStatus] ?? status;
}

export function courierName(code: string) {
  return COURIERS[code]?.name ?? code;
}

export function trackingUrl(code: string, trackingNumber: string) {
  return COURIERS[code]?.trackingUrl(trackingNumber) ?? null;
}

export function formatWon(value: number) {
  return `${value.toLocaleString("ko-KR")}원`;
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export function itemOptionText(item: OrderItem) {
  return [item.weight, item.grind].filter(Boolean).join(" · ");
}

export function isValidOrderNumber(value: string) {
  return /^[A-Za-z0-9_-]{6,64}$/.test(value);
}

export function paymentTone(status: string): "ok" | "warn" | "bad" | "muted" {
  if (status === "paid") return "ok";
  if (["confirming", "awaiting_deposit", "partially_refunded"].includes(status)) return "warn";
  if (["failed", "canceled", "refunded"].includes(status)) return "bad";
  return "muted";
}
