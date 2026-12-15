"use client";

import { useState } from "react";
import { CancelRequestPanel } from "@/components/orders/CancelRequestPanel";
import { OrderDetailView } from "@/components/orders/OrderDetailView";
import type { OrderDetail } from "@/lib/orders/labels";

const INPUT_CLASS =
  "h-12 rounded-sm border border-border bg-background px-4 text-base text-foreground outline-none transition-colors placeholder:text-foreground/30 focus:border-primary";

export function GuestOrderLookup() {
  const [orderNumber, setOrderNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderDetail | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage(null);
    setOrder(null);
    try {
      const response = await fetch("/api/orders/guest-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber: orderNumber.trim(), phone }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        order?: OrderDetail;
        message?: string;
      };
      if (response.ok && body.order) {
        setOrder(body.order);
      } else {
        setMessage(body.message ?? "주문을 조회하지 못했습니다.");
      }
    } catch {
      setMessage("네트워크 연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-8">
      <form
        onSubmit={handleSubmit}
        className="grid gap-4 rounded-sm border border-border bg-surface px-5 py-6 sm:px-6"
      >
        <label className="flex flex-col gap-2 text-sm text-foreground/70">
          주문번호
          <input
            required
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            placeholder="예: PI_20261211_..."
            autoComplete="off"
            maxLength={64}
            className={INPUT_CLASS}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm text-foreground/70">
          주문자 휴대폰 번호
          <input
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="숫자만 입력"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={13}
            className={INPUT_CLASS}
          />
        </label>
        <p className="text-xs leading-relaxed text-foreground/50">
          주문번호는 결제 완료 화면과 결제 알림에서 확인할 수 있습니다. 개인정보 보호를 위해
          연락처 등 일부 정보는 가려서 표시되며, 잘못된 정보로 여러 번 조회하면 잠시 조회가
          제한됩니다.
        </p>
        {message && (
          <p role="alert" className="text-sm text-red-700">
            {message}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-8 text-sm text-background disabled:opacity-60"
        >
          {loading ? "조회 중..." : "주문 조회"}
        </button>
      </form>

      {order && (
        <div className="grid gap-5">
          <OrderDetailView order={order} masked />
          <CancelRequestPanel key={order.order_number} order={order} mode="guest" guestPhone={phone} />
        </div>
      )}
    </div>
  );
}
