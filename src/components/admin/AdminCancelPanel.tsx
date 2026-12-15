"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime, formatWon, type OrderDetail } from "@/lib/orders/labels";

const CANCEL_STATUS_LABELS = { pending: "확인 중", completed: "취소 완료", failed: "취소 실패" } as const;
const FIELD = "rounded-md border border-border bg-white px-3 text-sm text-foreground outline-none focus:border-[#0f3025]";

export function AdminCancelPanel({ order, isAdmin }: { order: OrderDetail; isAdmin: boolean }) {
  const router = useRouter();
  const openRequest = order.staff?.cancel_requests?.find((request) => request.status === "requested") ?? null;
  const [reason, setReason] = useState(openRequest ? `고객 요청: ${openRequest.reason}`.slice(0, 200) : "");
  const [confirmed, setConfirmed] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [busy, setBusy] = useState<"cancel" | "reject" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const cancellations = order.staff?.cancellations ?? [];
  const inProgress = cancellations.find((item) => item.status === "pending");
  const cancelable =
    order.payment_status === "paid" && order.status === "paid" && order.payment?.status === "confirmed";
  const virtualAccount = order.payment?.method === "가상계좌";

  async function post(kind: "cancel" | "reject") {
    setBusy(kind);
    setMessage(null);
    try {
      const url =
        kind === "cancel"
          ? `/api/admin/orders/${encodeURIComponent(order.order_number)}/cancel`
          : `/api/admin/orders/${encodeURIComponent(order.order_number)}/cancel-request/reject`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          kind === "cancel"
            ? { reason: inProgress ? inProgress.reason : reason, expectedAmount: order.total_amount, confirmed: true }
            : { note: rejectNote },
        ),
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      setMessage({ ok: response.ok, text: body.message ?? (response.ok ? "처리했습니다." : "처리하지 못했습니다.") });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "네트워크 오류입니다. '취소 상태 다시 확인'으로 결과를 확인해 주세요." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 grid gap-4 text-sm">
      {openRequest && (
        <div className="rounded-md border border-amber-700/30 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
          <p className="font-medium">
            고객 취소 요청 ({openRequest.requester === "member" ? "회원" : "비회원"}) · {formatDateTime(openRequest.created_at)}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words">{openRequest.reason}</p>
        </div>
      )}

      {!isAdmin ? (
        <p className="text-xs text-foreground/55">취소·환불 승인은 관리자만 할 수 있습니다.</p>
      ) : inProgress ? (
        <div className="grid gap-2">
          <p className="text-xs leading-relaxed text-foreground/65">
            {formatWon(inProgress.amount)} 취소 결과를 확인하고 있습니다{inProgress.error_code ? ` (${inProgress.error_code})` : ""}.
            다시 확인해도 같은 요청으로 처리되어 중복 취소되지 않습니다.
          </p>
          <button type="button" onClick={() => post("cancel")} disabled={busy !== null} className="h-10 rounded-md bg-[#0f3025] text-sm text-white disabled:opacity-60">
            {busy === "cancel" ? "확인 중..." : "취소 상태 다시 확인"}
          </button>
        </div>
      ) : cancelable && !virtualAccount ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void post("cancel");
          }}
          className="grid gap-2.5"
        >
          <label className="grid gap-1.5 text-xs text-foreground/60">
            취소 사유 (토스페이먼츠에 전달)
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={200} rows={2} required className={`${FIELD} py-2`} />
          </label>
          <div className="rounded-md bg-[#f4f3ef] px-3 py-2.5 text-xs leading-relaxed">
            전액 취소 금액 <strong className="text-[#0f3025]">{formatWon(order.total_amount)}</strong> · {order.payment?.method ?? "-"}
            {(order.fulfillment_status === "shipped" || order.fulfillment_status === "delivered") && (
              <p className="mt-1 text-red-700">이미 발송된 주문입니다. 반품 회수 여부를 확인한 뒤 진행하세요.</p>
            )}
          </div>
          <label className="flex items-start gap-2 text-xs text-foreground/75">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0f3025]" />
            취소 사유와 환불 금액 {formatWon(order.total_amount)}을 확인했으며, 전액 취소를 승인합니다.
          </label>
          <button type="submit" disabled={!confirmed || !reason.trim() || busy !== null} className="h-10 rounded-md bg-red-700 text-sm text-white disabled:opacity-40">
            {busy === "cancel" ? "취소 처리 중..." : "전액 취소 승인"}
          </button>
          <p className="text-[11px] text-foreground/45">부분 취소는 아직 지원하지 않습니다. 토스페이먼츠 관리자 화면을 이용해 주세요.</p>
        </form>
      ) : (
        <p className="text-xs text-foreground/55">
          {virtualAccount
            ? "가상계좌 결제는 환불 계좌가 필요해 토스페이먼츠 관리자 화면에서 처리해 주세요."
            : "결제완료 상태가 아니어서 취소할 수 없습니다."}
        </p>
      )}

      {isAdmin && openRequest && !inProgress && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void post("reject");
          }}
          className="grid gap-2 border-t border-border pt-3"
        >
          <label className="grid gap-1.5 text-xs text-foreground/60">
            취소 요청 거절 사유 (고객에게 표시)
            <input value={rejectNote} onChange={(event) => setRejectNote(event.target.value)} maxLength={500} required className={`${FIELD} h-10`} />
          </label>
          <button type="submit" disabled={!rejectNote.trim() || busy !== null} className="h-9 rounded-md border border-border text-xs text-foreground/75 disabled:opacity-40">
            {busy === "reject" ? "처리 중..." : "취소 요청 거절"}
          </button>
        </form>
      )}

      {message && (
        <p role="status" className={`text-xs ${message.ok ? "text-[#0f3025]" : "text-red-700"}`}>
          {message.text}
        </p>
      )}

      {cancellations.length > 0 && (
        <ol className="grid gap-1.5 border-t border-border pt-3 text-xs text-foreground/70">
          {cancellations.map((item) => (
            <li key={item.id}>
              <span className="text-foreground/45">{formatDateTime(item.created_at)}</span> {formatWon(item.amount)} ·{" "}
              {CANCEL_STATUS_LABELS[item.status]}
              {item.error_code && <span className="text-foreground/45"> ({item.error_code})</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
