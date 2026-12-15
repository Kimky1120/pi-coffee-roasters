"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FULFILLMENT_STEPS,
  fulfillmentStepLabel,
  type FulfillmentStatus,
} from "@/lib/orders/labels";

export function FulfillmentForm({
  orderNumber,
  currentStatus,
  currentTracking,
  shippable,
  isAdmin,
}: {
  orderNumber: string;
  currentStatus: FulfillmentStatus;
  currentTracking: string | null;
  shippable: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<FulfillmentStatus>(currentStatus);
  const [tracking, setTracking] = useState(currentTracking ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (!shippable) {
    return (
      <p className="mt-3 rounded-md bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
        결제가 완료되지 않았거나 취소·환불된 주문이라 배송 처리할 수 없습니다.
      </p>
    );
  }

  const currentIndex = FULFILLMENT_STEPS.indexOf(currentStatus);
  // Staff can only move forward; the database enforces the same rule.
  const options = FULFILLMENT_STEPS.filter(
    (step, index) => isAdmin || index >= currentIndex,
  );
  const needsTracking = status === "shipped" || status === "delivered";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderNumber)}/fulfillment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, trackingNumber: tracking }),
        },
      );
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        changed?: boolean;
      };
      if (!response.ok) {
        setMessage({ ok: false, text: body.message ?? "저장하지 못했습니다." });
        return;
      }
      setMessage({ ok: true, text: body.changed === false ? "변경된 내용이 없습니다." : "저장했습니다." });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "네트워크 오류로 저장하지 못했습니다." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-3 grid gap-3">
      <label className="grid gap-1.5 text-xs text-foreground/60">
        배송 상태
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value as FulfillmentStatus)}
          className="h-10 rounded-md border border-border bg-white px-3 text-sm text-foreground outline-none focus:border-[#0f3025]"
        >
          {options.map((step) => (
            <option key={step} value={step}>
              {fulfillmentStepLabel(step)}
              {step === currentStatus ? " (현재)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5 text-xs text-foreground/60">
        택배사
        <input value="CJ대한통운" readOnly className="h-10 rounded-md border border-border bg-[#f4f3ef] px-3 text-sm text-foreground/70" />
      </label>
      <label className="grid gap-1.5 text-xs text-foreground/60">
        송장번호 {needsTracking && <span className="text-red-700">(필수)</span>}
        <input
          value={tracking}
          onChange={(event) => setTracking(event.target.value)}
          inputMode="numeric"
          placeholder="숫자 10~14자리"
          maxLength={20}
          className="h-10 rounded-md border border-border bg-white px-3 font-mono text-sm text-foreground outline-none focus:border-[#0f3025]"
        />
      </label>
      {message && (
        <p role="status" className={`text-xs ${message.ok ? "text-[#0f3025]" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="h-10 rounded-md bg-[#0f3025] text-sm text-white disabled:opacity-60"
      >
        {saving ? "저장 중..." : "배송 정보 저장"}
      </button>
      {!isAdmin && (
        <p className="text-[11px] leading-relaxed text-foreground/45">
          이전 단계로 되돌리기는 관리자만 할 수 있습니다.
        </p>
      )}
    </form>
  );
}
