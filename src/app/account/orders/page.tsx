import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FulfillmentBadge, PaymentBadge } from "@/components/orders/OrderDetailView";
import { formatDate, formatWon, itemOptionText } from "@/lib/orders/labels";
import { getMemberOrders, getSessionUser } from "@/lib/orders/server";

export const metadata: Metadata = {
  title: "주문내역",
  robots: { index: false, follow: false },
};

export default async function AccountOrdersPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  let orders: Awaited<ReturnType<typeof getMemberOrders>> | null = null;
  try {
    orders = await getMemberOrders(user.id);
  } catch {
    orders = null;
  }

  return (
    <main className="min-h-screen flex-1 bg-background px-5 pb-24 pt-28 sm:px-8 sm:pb-32 sm:pt-36">
      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-8 border-b border-border pb-8 sm:mb-10">
          <span className="font-sans text-xs tracking-[0.2em] text-primary/50">ORDER HISTORY</span>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h1 className="font-display text-4xl font-medium tracking-tight text-primary sm:text-5xl">
              주문내역
            </h1>
            <Link
              href="/account"
              className="w-fit text-sm text-foreground/55 underline-offset-4 hover:text-primary hover:underline"
            >
              마이페이지로 돌아가기
            </Link>
          </div>
        </header>

        {orders === null ? (
          <p className="rounded-sm border border-border bg-surface px-6 py-10 text-center text-sm text-foreground/60">
            주문내역을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
          </p>
        ) : orders.length === 0 ? (
          <div className="rounded-sm border border-border bg-surface px-6 py-12 text-center text-sm text-foreground/60">
            아직 주문내역이 없습니다.
            <div className="mt-5">
              <Link href="/#our-coffee" className="font-medium text-primary underline-offset-4 hover:underline">
                원두 둘러보기
              </Link>
            </div>
          </div>
        ) : (
          <ul className="grid gap-4">
            {orders.map((order) => (
              <li key={order.order_number}>
                <Link
                  href={`/account/orders/${encodeURIComponent(order.order_number)}`}
                  className="block rounded-sm border border-border bg-background px-5 py-4 transition-colors hover:border-primary/50 sm:px-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-sm font-medium text-foreground">{formatDate(order.created_at)}</span>
                      <span className="font-mono text-xs text-foreground/45">{order.order_number}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <PaymentBadge status={order.payment_status} />
                      <FulfillmentBadge order={order} />
                    </div>
                  </div>
                  <ul className="mt-3 grid gap-1">
                    {order.items.map((item, index) => (
                      <li key={index} className="text-sm text-foreground/80">
                        {item.product_name}
                        <span className="text-foreground/50"> · {itemOptionText(item)} · {item.quantity}개</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-sm">
                    <span className="text-foreground/50">결제금액</span>
                    <span className="font-medium text-primary">{formatWon(order.total_amount)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
