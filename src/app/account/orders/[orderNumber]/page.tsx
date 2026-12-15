import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CancelRequestPanel } from "@/components/orders/CancelRequestPanel";
import { OrderDetailView } from "@/components/orders/OrderDetailView";
import { getMemberOrder, getSessionUser } from "@/lib/orders/server";

export const metadata: Metadata = {
  title: "주문 상세",
  robots: { index: false, follow: false },
};

export default async function AccountOrderDetailPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const { orderNumber } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");

  // Returns null for another member's or a guest order: same 404 as "missing".
  const order = await getMemberOrder(user.id, decodeURIComponent(orderNumber));
  if (!order) notFound();

  return (
    <main className="min-h-screen flex-1 bg-background px-5 pb-24 pt-28 sm:px-8 sm:pb-32 sm:pt-36">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-8 flex flex-col gap-3 border-b border-border pb-8 sm:flex-row sm:items-end sm:justify-between">
          <h1 className="font-display text-4xl font-medium tracking-tight text-primary">주문 상세</h1>
          <Link
            href="/account/orders"
            className="w-fit text-sm text-foreground/55 underline-offset-4 hover:text-primary hover:underline"
          >
            주문내역으로 돌아가기
          </Link>
        </header>
        <div className="grid gap-5">
          <OrderDetailView order={order} />
          <CancelRequestPanel order={order} mode="member" />
        </div>
      </div>
    </main>
  );
}
