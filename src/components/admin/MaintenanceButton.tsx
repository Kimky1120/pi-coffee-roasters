"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function MaintenanceButton() {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/maintenance", { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        lookupAttemptsPurged?: number;
        expired?: number;
        reconciled?: number;
        cancellations?: number;
        reconcileErrors?: number;
        emails?: { sent: number; failed: number; suppressed: number; skipped: boolean };
      };
      if (!response.ok) {
        setResult(body.message ?? "실행하지 못했습니다.");
        return;
      }
      setResult(
        `만료 표시 ${body.expired ?? 0}건 · 결제 재확인 ${body.reconciled ?? 0}건 · 취소 재확인 ${body.cancellations ?? 0}건` +
          (body.reconcileErrors ? ` · 확인 실패 ${body.reconcileErrors}건` : "") +
          ` · 조회 기록 삭제 ${body.lookupAttemptsPurged ?? 0}건` +
          (body.emails?.skipped
            ? " · 이메일 미설정"
            : ` · 메일 발송 ${body.emails?.sent ?? 0} / 실패 ${body.emails?.failed ?? 0} / 테스트 차단 ${body.emails?.suppressed ?? 0}`),
      );
      router.refresh();
    } catch {
      setResult("네트워크 오류로 실행하지 못했습니다.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        onClick={run}
        disabled={running}
        className="h-9 rounded-md border border-[#0f3025] px-3 text-xs text-[#0f3025] disabled:opacity-60"
      >
        {running ? "정리 중..." : "결제대기 정리 · 알림 재시도"}
      </button>
      {result && <p role="status" className="text-[11px] text-foreground/60">{result}</p>}
    </div>
  );
}
