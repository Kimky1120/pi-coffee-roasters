import Link from "next/link";
import { MaintenanceButton } from "@/components/admin/MaintenanceButton";
import { FulfillmentBadge, PaymentBadge, StatusBadge } from "@/components/orders/OrderDetailView";
import { requireStaffPage } from "@/lib/orders/admin-guard";
import { formatDateTime, formatWon, itemOptionText } from "@/lib/orders/labels";
import {
  ADMIN_PAGE_SIZE,
  getAdminOrders,
  getAdminSummary,
  type AdminOrderFilters,
} from "@/lib/orders/server";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const VIEWS = [
  { key: "all", label: "전체" },
  { key: "new", label: "신규 주문" },
  { key: "preparing", label: "상품준비중" },
  { key: "shipped", label: "배송중" },
  { key: "delivered", label: "배송완료" },
  { key: "cancel_requested", label: "취소 요청" },
  { key: "cancel", label: "취소·환불" },
  { key: "unpaid", label: "미결제" },
  { key: "expired", label: "만료" },
] as const;

function single(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function readDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function readFilters(params: Record<string, string | string[] | undefined>): AdminOrderFilters {
  const view = single(params.view);
  const page = Number(single(params.page));
  return {
    view: VIEWS.some((item) => item.key === view) ? view : "all",
    query: single(params.q).trim().slice(0, 100),
    from: readDate(single(params.from)),
    to: readDate(single(params.to)),
    includeTest: single(params.test) === "1",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

function hrefWith(filters: AdminOrderFilters, patch: Partial<AdminOrderFilters>) {
  const next = { ...filters, ...patch };
  const params = new URLSearchParams();
  if (next.view !== "all") params.set("view", next.view);
  if (next.query) params.set("q", next.query);
  if (next.from) params.set("from", next.from);
  if (next.to) params.set("to", next.to);
  if (next.includeTest) params.set("test", "1");
  if (next.page > 1) params.set("page", String(next.page));
  const query = params.toString();
  return query ? `/admin?${query}` : "/admin";
}

const FIELD_CLASS =
  "h-10 rounded-md border border-border bg-white px-3 text-sm text-foreground outline-none focus:border-[#0f3025]";

export default async function AdminOrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, role } = await requireStaffPage();
  const filters = readFilters(await searchParams);
  const [summary, list] = await Promise.all([
    getAdminSummary(user.id, filters.includeTest),
    getAdminOrders(user.id, filters),
  ]);
  const pageCount = Math.max(1, Math.ceil(list.total / ADMIN_PAGE_SIZE));

  const cards = [
    { key: "new", label: "신규 주문", value: summary.new, hint: "결제완료 · 처리 전" },
    { key: "cancel_requested", label: "취소 요청", value: summary.cancel_requests, hint: summary.cancel_pending > 0 ? `취소 확인 중 ${summary.cancel_pending}건` : "고객 요청 대기" },
    { key: "preparing", label: "상품준비중", value: summary.preparing },
    { key: "shipped", label: "배송중", value: summary.shipped },
  ] as const;

  return (
    <div className="grid gap-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#0f3025]/60">PI COFFEE ROASTERS ADMIN</p>
          <h1 className="mt-1 text-2xl font-semibold text-[#0f3025] sm:text-3xl">주문 관리</h1>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <p className="text-xs text-foreground/55">
            {role === "admin" ? "관리자" : "직원"} 권한 · 오늘 결제 {summary.paid_today}건
            {summary.awaiting_deposit > 0 && ` · 입금대기 ${summary.awaiting_deposit}건`}
            {summary.cancel > 0 && ` · 취소·환불 ${summary.cancel}건`}
          </p>
          {role === "admin" && <MaintenanceButton />}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <Link
            key={card.key}
            href={hrefWith(filters, { view: card.key, page: 1 })}
            className={`rounded-lg border bg-white px-4 py-4 transition-colors hover:border-[#0f3025]/60 ${
              filters.view === card.key ? "border-[#0f3025]" : "border-border"
            }`}
          >
            <p className="text-xs text-foreground/60">{card.label}</p>
            <p className="mt-1 text-2xl font-semibold text-[#0f3025]">{card.value}</p>
            {"hint" in card && <p className="mt-0.5 text-[11px] text-foreground/45">{card.hint}</p>}
          </Link>
        ))}
      </section>

      <section className="rounded-lg border border-border bg-white">
        <nav className="flex gap-1 overflow-x-auto border-b border-border px-3 pt-2" aria-label="주문 상태">
          {VIEWS.map((item) => (
            <Link
              key={item.key}
              href={hrefWith(filters, { view: item.key, page: 1 })}
              className={`shrink-0 border-b-2 px-3 pb-2 pt-1 text-sm ${
                filters.view === item.key
                  ? "border-[#0f3025] font-medium text-[#0f3025]"
                  : "border-transparent text-foreground/55 hover:text-[#0f3025]"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <form method="get" className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]">
          {filters.view !== "all" && <input type="hidden" name="view" value={filters.view} />}
          <input
            name="q"
            defaultValue={filters.query}
            placeholder="주문번호, 이름, 이메일, 연락처·송장 4자리 이상"
            className={FIELD_CLASS}
          />
          <label className="flex items-center gap-2 text-xs text-foreground/60">
            시작
            <input type="date" name="from" defaultValue={filters.from ?? ""} className={FIELD_CLASS} />
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground/60">
            종료
            <input type="date" name="to" defaultValue={filters.to ?? ""} className={FIELD_CLASS} />
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground/70">
            <input
              type="checkbox"
              name="test"
              value="1"
              defaultChecked={filters.includeTest}
              className="h-4 w-4 accent-[#0f3025]"
            />
            테스트 주문 포함 ({summary.test_orders})
          </label>
          <div className="flex gap-2">
            <button type="submit" className="h-10 rounded-md bg-[#0f3025] px-5 text-sm text-white">
              검색
            </button>
            <Link href="/admin" className="inline-flex h-10 items-center rounded-md border border-border px-4 text-sm text-foreground/70">
              초기화
            </Link>
          </div>
        </form>

        <p className="px-4 pt-3 text-xs text-foreground/55">총 {list.total}건</p>

        {list.orders.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-foreground/50">조건에 맞는 주문이 없습니다.</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="text-xs text-foreground/50">
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5 font-normal">주문일시</th>
                    <th className="px-4 py-2.5 font-normal">주문번호</th>
                    <th className="px-4 py-2.5 font-normal">주문자 / 받는 분</th>
                    <th className="px-4 py-2.5 font-normal">상품</th>
                    <th className="px-4 py-2.5 text-right font-normal">결제금액</th>
                    <th className="px-4 py-2.5 font-normal">결제</th>
                    <th className="px-4 py-2.5 font-normal">배송</th>
                  </tr>
                </thead>
                <tbody>
                  {list.orders.map((order) => (
                    <tr key={order.order_number} className="border-b border-border last:border-0 hover:bg-[#0f3025]/[0.03]">
                      <td className="whitespace-nowrap px-4 py-3 text-foreground/70">{formatDateTime(order.created_at)}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(order.order_number)}`}
                          className="font-mono text-xs text-[#0f3025] underline-offset-4 hover:underline"
                        >
                          {order.order_number}
                        </Link>
                        <div className="mt-1 flex gap-1">
                          {order.is_test && <StatusBadge label="테스트" tone="warn" />}
                          {order.cancel_requested && <StatusBadge label="취소요청" tone="bad" />}
                          {order.expired && <StatusBadge label="만료" />}
                          <StatusBadge label={order.is_member_order ? "회원" : "비회원"} />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {order.orderer_name}
                        <span className="text-foreground/45"> / {order.recipient_name}</span>
                      </td>
                      <td className="max-w-[260px] px-4 py-3 text-foreground/75">
                        {order.items[0]?.product_name}
                        {order.items[0] && (
                          <span className="text-foreground/45"> · {itemOptionText(order.items[0])} · {order.items[0].quantity}개</span>
                        )}
                        {order.items.length > 1 && <span className="text-foreground/45"> 외 {order.items.length - 1}건</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium">{formatWon(order.total_amount)}</td>
                      <td className="px-4 py-3"><PaymentBadge status={order.payment_status} /></td>
                      <td className="px-4 py-3">
                        <FulfillmentBadge order={order} />
                        {order.tracking_number && (
                          <div className="mt-1 font-mono text-[11px] text-foreground/50">{order.tracking_number}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="grid gap-px bg-border lg:hidden">
              {list.orders.map((order) => (
                <li key={order.order_number} className="bg-white">
                  <Link href={`/admin/orders/${encodeURIComponent(order.order_number)}`} className="block px-4 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-foreground/55">{formatDateTime(order.created_at)}</span>
                      <span className="text-sm font-medium">{formatWon(order.total_amount)}</span>
                    </div>
                    <p className="mt-1 truncate font-mono text-xs text-[#0f3025]">{order.order_number}</p>
                    <p className="mt-1 truncate text-sm text-foreground/80">
                      {order.orderer_name} · {order.items[0]?.product_name}
                      {order.items.length > 1 && ` 외 ${order.items.length - 1}건`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {order.is_test && <StatusBadge label="테스트" tone="warn" />}
                      {order.cancel_requested && <StatusBadge label="취소요청" tone="bad" />}
                      {order.expired && <StatusBadge label="만료" />}
                      <PaymentBadge status={order.payment_status} />
                      <FulfillmentBadge order={order} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {pageCount > 1 && (
          <nav className="flex items-center justify-center gap-3 border-t border-border p-3 text-sm" aria-label="페이지">
            {filters.page > 1 ? (
              <Link href={hrefWith(filters, { page: filters.page - 1 })} className="text-[#0f3025]">이전</Link>
            ) : (
              <span className="text-foreground/30">이전</span>
            )}
            <span className="text-foreground/60">{filters.page} / {pageCount}</span>
            {filters.page < pageCount ? (
              <Link href={hrefWith(filters, { page: filters.page + 1 })} className="text-[#0f3025]">다음</Link>
            ) : (
              <span className="text-foreground/30">다음</span>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
