"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SITE_CONFIG } from "@/constants/site";
import { formatDateTime, type OrderDetail } from "@/lib/orders/labels";

const FIELD_CLASS =
  "rounded-sm border border-border bg-background px-4 text-base text-foreground outline-none transition-colors placeholder:text-foreground/30 focus:border-primary";

function ReturnInquiry() {
  return (
    <div className="grid gap-2 text-sm leading-relaxed text-foreground/70">
      <p>
        배송이 시작된 주문은 반품·환불 문의로 접수해 주세요. 상품을 받은 날부터 7일 이내에
        청약철회(반품)를 요청할 수 있으며, 관계 법령에 따른 소비자의 권리는 제한되지 않습니다.
      </p>
      <ul className="grid gap-1 text-foreground/80">
        <li>
          전화{" "}
          <a href={`tel:${SITE_CONFIG.contact.phone}`} className="text-primary underline underline-offset-4">
            {SITE_CONFIG.contact.phone}
          </a>{" "}
          <span className="text-foreground/50">({SITE_CONFIG.contact.hours})</span>
        </li>
        <li>
          이메일{" "}
          <a href={`mailto:${SITE_CONFIG.contact.email}`} className="text-primary underline underline-offset-4">
            {SITE_CONFIG.contact.email}
          </a>
        </li>
        {SITE_CONFIG.kakaoChatUrl && (
          <li>
            <a href={SITE_CONFIG.kakaoChatUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">
              카카오톡 채널 상담
            </a>
          </li>
        )}
      </ul>
      <Link href="/shipping-policy" className="w-fit text-primary underline underline-offset-4">
        배송·교환·반품 안내 보기
      </Link>
    </div>
  );
}

/**
 * Before shipping: cancel request (admin approves the actual refund).
 * After shipping: return/refund inquiry channels.
 */
export function CancelRequestPanel({
  order,
  mode,
  guestPhone,
}: {
  order: OrderDetail;
  mode: "member" | "guest";
  guestPhone?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [phone, setPhone] = useState(guestPhone ?? "");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [requested, setRequested] = useState(false);

  const paid = order.payment_status === "paid" && order.status === "paid";
  const shipped = order.fulfillment_status === "shipped" || order.fulfillment_status === "delivered";
  const request = order.cancel_request;
  const openRequest = requested || request?.status === "requested";

  if (order.status === "canceled" || order.status === "refunded") {
    return (
      <Panel title="취소·환불">
        <p className="text-sm leading-relaxed text-foreground/65">
          결제가 취소된 주문입니다. 카드 결제는 카드사 사정에 따라 취소 반영까지 영업일 기준 3~4일이 걸릴 수 있습니다.
        </p>
      </Panel>
    );
  }
  if (!paid && order.status !== "partially_refunded") return null;

  if (shipped || order.status === "partially_refunded") {
    return (
      <Panel title="반품·환불 문의">
        <ReturnInquiry />
      </Panel>
    );
  }

  if (order.cancel_in_progress) {
    return (
      <Panel title="주문 취소">
        <p className="text-sm text-foreground/65">취소가 처리되고 있습니다. 완료되면 이메일로 안내해 드립니다.</p>
      </Panel>
    );
  }

  if (openRequest) {
    return (
      <Panel title="주문 취소">
        <p className="text-sm leading-relaxed text-foreground/65">
          취소 요청이 접수되었습니다{request?.created_at && !requested ? ` (${formatDateTime(request.created_at)})` : ""}.
          확인 후 결제 취소를 진행하고 이메일로 안내해 드립니다.
        </p>
      </Panel>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setMessage(null);
    try {
      const response = await fetch(
        mode === "member"
          ? `/api/orders/${encodeURIComponent(order.order_number)}/cancel-request`
          : "/api/orders/guest-cancel-request",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            mode === "member"
              ? { reason }
              : { reason, orderNumber: order.order_number, phone },
          ),
        },
      );
      const body = (await response.json().catch(() => ({}))) as { message?: string; state?: string };
      if (response.ok) {
        setRequested(true);
        if (mode === "member") router.refresh();
      } else {
        setMessage({ ok: false, text: body.message ?? "취소 요청을 처리하지 못했습니다." });
      }
    } catch {
      setMessage({ ok: false, text: "네트워크 연결을 확인한 뒤 다시 시도해 주세요." });
    } finally {
      setSending(false);
    }
  }

  return (
    <Panel title="주문 취소">
      {request?.status === "rejected" && (
        <p className="mb-3 rounded-sm bg-surface px-3 py-2.5 text-sm leading-relaxed text-foreground/70">
          이전 취소 요청이 처리되지 않았습니다{request.admin_note ? `: ${request.admin_note}` : "."}
        </p>
      )}
      <p className="text-sm leading-relaxed text-foreground/65">
        배송이 시작되기 전까지 취소를 요청할 수 있습니다. 요청을 확인한 뒤 결제금액 전액을 취소해 드립니다.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 inline-flex h-11 items-center justify-center rounded-full border border-primary px-6 text-sm text-primary"
        >
          주문 취소 요청
        </button>
      ) : (
        <form onSubmit={submit} className="mt-4 grid gap-3">
          <label className="flex flex-col gap-2 text-sm text-foreground/70">
            취소 사유
            <textarea
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={3}
              placeholder="예: 주문 상품 변경, 배송지 오류"
              className={`${FIELD_CLASS} py-3`}
            />
          </label>
          {mode === "guest" && !guestPhone && (
            <label className="flex flex-col gap-2 text-sm text-foreground/70">
              주문자 휴대폰 번호 (본인 확인)
              <input
                required
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                inputMode="numeric"
                maxLength={13}
                className={`${FIELD_CLASS} h-12`}
              />
            </label>
          )}
          {message && (
            <p role="alert" className="text-sm text-red-700">
              {message.text}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm text-background disabled:opacity-60"
            >
              {sending ? "요청 중..." : "취소 요청 보내기"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-full border border-border px-6 text-sm text-foreground/70"
            >
              닫기
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-sm border border-border bg-background">
      <h2 className="border-b border-border px-5 py-3.5 text-sm font-medium text-primary sm:px-6">{title}</h2>
      <div className="px-5 py-4 sm:px-6">{children}</div>
    </section>
  );
}
