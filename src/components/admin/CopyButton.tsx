"use client";

import { useState } from "react";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`${label} 복사`}
      className="h-8 shrink-0 rounded-md border border-border px-2.5 text-xs text-[#0f3025] hover:border-[#0f3025]"
    >
      {copied ? "복사됨" : "복사"}
    </button>
  );
}

export function CopyRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-[11px] text-foreground/50">{label}</p>
        <p className="break-all text-sm text-foreground/85">{value}</p>
      </div>
      <CopyButton value={value} label={label} />
    </div>
  );
}
