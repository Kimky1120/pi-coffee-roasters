import type { Metadata } from "next";
import Link from "next/link";
import { CancelRequestPanel } from "@/components/orders/CancelRequestPanel";
import { GuestOrderLookup } from "@/components/orders/GuestOrderLookup";
import { OrderDetailView } from "@/components/orders/OrderDetailView";
import { getGuestOrderFromCookie } from "@/lib/orders/server";

export const metadata: Metadata = {
  title: "비회원 주문 조회",
  robots: { index: false, follow: false },
};

export default async function OrderLookupPage() {
  // Right after a guest checkout the 1-hour lookup cookie shows the order directly.
  const recentOrder = await getGuestOrderFromCookie();

  return (
    <main className="min-h-screen flex-1 bg-background px-5 pb-24 pt-28 sm:px-8 sm:pb-32 sm:pt-36">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-8 border-b border-border pb-8">
          <span className="font-sans text-xs tracking-[0.2em] text-primary/50">GUEST ORDER</span>
          <h1 className="mt-3 font-display text-4xl font-medium tracking-tight text-primary">
            비회원 주문 조회
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-foreground/55">
            회원으로 주문하셨다면{" "}
            <Link href="/login" className="text-primary underline underline-offset-4">
              로그인
            </Link>{" "}
            후 마이페이지 주문내역에서 확인해 주세요.
          </p>
        </header>

        {recentOrder && (
          <div className="mb-10">
            <p className="mb-4 text-sm text-foreground/60">방금 결제하신 주문입니다.</p>
            <div className="grid gap-5">
              <OrderDetailView order={recentOrder} masked />
              <CancelRequestPanel order={recentOrder} mode="guest" />
            </div>
          </div>
        )}

        <GuestOrderLookup />
      </div>
    </main>
  );
}
