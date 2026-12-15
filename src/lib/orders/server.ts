import "server-only";

import { cookies, headers } from "next/headers";
import { ORDER_LOOKUP_COOKIE, parseOrderLookupCookie } from "@/lib/checkout/security";
import { getLookupHashSecret, hashClientIp } from "@/lib/orders/client-key";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  isValidOrderNumber,
  type AdminOrderRow,
  type OrderDetail,
  type OrderSummary,
} from "@/lib/orders/labels";

// All order reads/writes go through service_role-only RPCs. The caller's
// identity always comes from the verified Supabase session, never from input.

export type StaffRole = "staff" | "admin";

export class OrderAccessError extends Error {}

export async function getSessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function getMemberOrders(userId: string) {
  const { data, error } = await getSupabaseAdminClient().rpc("member_list_orders", {
    p_user_id: userId,
  });
  if (error) throw new Error("Order list unavailable.");
  return (data ?? []) as OrderSummary[];
}

export async function getMemberOrder(userId: string, orderNumber: string) {
  if (!isValidOrderNumber(orderNumber)) return null;
  const { data, error } = await getSupabaseAdminClient().rpc("member_get_order", {
    p_user_id: userId,
    p_order_number: orderNumber,
  });
  if (error) throw new Error("Order unavailable.");
  return (data ?? null) as OrderDetail | null;
}

/** Guest order proven by the 1-hour checkout cookie, if present. */
export async function getGuestOrderFromCookie() {
  const cookieStore = await cookies();
  const lookup = parseOrderLookupCookie(cookieStore.get(ORDER_LOOKUP_COOKIE)?.value);
  if (!lookup || !isValidOrderNumber(lookup.orderId)) return null;
  const { data, error } = await getSupabaseAdminClient().rpc("guest_get_order_by_token", {
    p_order_number: lookup.orderId,
    p_lookup_token_hash: lookup.tokenHash,
  });
  if (error) return null;
  return (data ?? null) as OrderDetail | null;
}

/** Throws ClientKeyConfigError when the HMAC key is missing (no unkeyed fallback). */
export async function getClientHash() {
  const secret = getLookupHashSecret();
  const headerStore = await headers();
  const ip =
    headerStore.get("x-real-ip") ??
    headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  return hashClientIp(ip, secret);
}

export async function lookupGuestOrder(orderNumber: string, phoneDigits: string) {
  const { data, error } = await getSupabaseAdminClient().rpc("guest_lookup_order", {
    p_order_number: orderNumber,
    p_phone_digits: phoneDigits,
    p_client_hash: await getClientHash(),
  });
  if (error) throw new Error("Guest lookup unavailable.");
  return data as
    | { state: "ok"; order: OrderDetail }
    | { state: "not_found" }
    | { state: "rate_limited" };
}

/** Role from the database; null for customers, guests or any error. */
export async function getStaffRole(userId: string | undefined | null) {
  if (!userId) return null;
  const { data, error } = await getSupabaseAdminClient().rpc("admin_get_role", {
    p_actor: userId,
  });
  if (error || (data !== "staff" && data !== "admin")) return null;
  return data as StaffRole;
}

export async function requireStaff() {
  const user = await getSessionUser();
  const role = await getStaffRole(user?.id);
  if (!user || !role) throw new OrderAccessError("Staff only.");
  return { user, role };
}

export type AdminOrderFilters = {
  view: string;
  query: string;
  from: string | null;
  to: string | null;
  includeTest: boolean;
  page: number;
};

export const ADMIN_PAGE_SIZE = 30;

export async function getAdminSummary(actorId: string, includeTest: boolean) {
  const { data, error } = await getSupabaseAdminClient().rpc("admin_order_summary", {
    p_actor: actorId,
    p_include_test: includeTest,
  });
  if (error) throw new Error("Summary unavailable.");
  return data as {
    new: number;
    preparing: number;
    shipped: number;
    cancel: number;
    cancel_requests: number;
    cancel_pending: number;
    awaiting_deposit: number;
    paid_today: number;
    test_orders: number;
  };
}

export async function getAdminOrders(actorId: string, filters: AdminOrderFilters) {
  const { data, error } = await getSupabaseAdminClient().rpc("admin_list_orders", {
    p_actor: actorId,
    p_view: filters.view,
    p_query: filters.query || null,
    p_from: filters.from,
    p_to: filters.to,
    p_include_test: filters.includeTest,
    p_limit: ADMIN_PAGE_SIZE,
    p_offset: (filters.page - 1) * ADMIN_PAGE_SIZE,
  });
  if (error) throw new Error("Order list unavailable.");
  return data as { total: number; orders: AdminOrderRow[] };
}

export async function getAdminOrder(actorId: string, orderNumber: string) {
  if (!isValidOrderNumber(orderNumber)) return null;
  const { data, error } = await getSupabaseAdminClient().rpc("admin_get_order", {
    p_actor: actorId,
    p_order_number: orderNumber,
  });
  if (error) throw new Error("Order unavailable.");
  return (data ?? null) as OrderDetail | null;
}

const FULFILLMENT_ERRORS: Record<string, { status: number; message: string }> = {
  ORDER_STAFF_REQUIRED: { status: 403, message: "권한이 없습니다." },
  ORDER_NOT_FOUND: { status: 404, message: "주문을 찾을 수 없습니다." },
  ORDER_NOT_SHIPPABLE: {
    status: 409,
    message: "결제가 완료되지 않았거나 취소된 주문은 배송 처리할 수 없습니다.",
  },
  FULFILLMENT_REVERT_ADMIN_ONLY: {
    status: 403,
    message: "배송 상태를 이전 단계로 되돌리는 것은 관리자만 할 수 있습니다.",
  },
  TRACKING_NUMBER_REQUIRED: { status: 400, message: "송장번호를 입력해 주세요." },
  INVALID_TRACKING_NUMBER: {
    status: 400,
    message: "송장번호는 숫자 10~14자리로 입력해 주세요.",
  },
  INVALID_FULFILLMENT_STATUS: { status: 400, message: "배송 상태가 올바르지 않습니다." },
  CANCEL_REQUEST_OPEN: {
    status: 409,
    message: "취소 요청 또는 취소 처리 중인 주문은 배송을 진행할 수 없습니다. 취소 요청을 먼저 처리해 주세요.",
  },
};

export async function updateFulfillment(
  actorId: string,
  orderNumber: string,
  status: string,
  trackingNumber: string | null,
) {
  const { data, error } = await getSupabaseAdminClient().rpc("admin_update_fulfillment", {
    p_actor: actorId,
    p_order_number: orderNumber,
    p_status: status,
    p_tracking_number: trackingNumber,
  });
  if (error) {
    const code = Object.keys(FULFILLMENT_ERRORS).find((key) =>
      error.message?.includes(key),
    );
    const mapped = code
      ? FULFILLMENT_ERRORS[code]
      : { status: 500, message: "배송 정보를 저장하지 못했습니다." };
    return { ok: false as const, ...mapped };
  }
  return {
    ok: true as const,
    data: data as { fulfillment_status: string; tracking_number: string | null; changed: boolean },
  };
}
