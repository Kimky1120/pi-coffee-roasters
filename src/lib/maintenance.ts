// Maintenance mode for the Seoul DB cutover. Used from src/proxy.ts.
// Web Crypto only, so it works in any proxy runtime.

export const MAINTENANCE_BYPASS_COOKIE = "pi_maintenance_bypass";
export const MAINTENANCE_ACCESS_PATH = "/__maintenance/access";
export const MAINTENANCE_EXIT_PATH = "/__maintenance/exit";
export const MAINTENANCE_BYPASS_TTL_SECONDS = 2 * 60 * 60;
const MIN_SECRET_LENGTH = 32;

export function isMaintenanceEnabled() {
  const value = process.env.MAINTENANCE_MODE?.trim().toLowerCase();
  return value === "1" || value === "true";
}

/** Null when missing or too short: then nobody can bypass (fail closed). */
export function getBypassSecret() {
  const secret = process.env.MAINTENANCE_BYPASS_SECRET?.trim() ?? "";
  return secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

const encoder = new TextEncoder();

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Compares the submitted key without leaking length or content timing. */
export async function isValidAccessKey(secret: string, submitted: string) {
  if (!submitted) return false;
  const [expected, actual] = await Promise.all([
    hmacHex(secret, "pi-maintenance-key"),
    hmacHex(submitted, "pi-maintenance-key"),
  ]);
  return constantTimeEqual(expected, actual);
}

export async function createBypassToken(secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  const expires = nowSeconds + MAINTENANCE_BYPASS_TTL_SECONDS;
  return `${expires}.${await hmacHex(secret, `pi-maintenance-bypass:${expires}`)}`;
}

export async function isValidBypassToken(
  secret: string,
  token: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (!token) return false;
  const match = /^(\d{10})\.([0-9a-f]{64})$/.exec(token);
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires <= nowSeconds || expires > nowSeconds + MAINTENANCE_BYPASS_TTL_SECONDS) return false;
  return constantTimeEqual(match[2], await hmacHex(secret, `pi-maintenance-bypass:${expires}`));
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function maintenancePageHtml(contact: { phone: string; email: string }) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>서비스 점검 중 | 파이커피로스터스</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f3ef;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1f1f1f">
<main style="max-width:440px;margin:24px;background:#fff;border-radius:8px;overflow:hidden;text-align:center">
<div style="background:#0f3025;color:#fff;padding:18px;font-weight:600;letter-spacing:.04em">PI COFFEE ROASTERS</div>
<div style="padding:32px 28px;line-height:1.7">
<h1 style="margin:0 0 12px;font-size:20px;color:#0f3025">서비스 점검 중입니다</h1>
<p style="margin:0;font-size:15px">더 안정적인 서비스를 위해 시스템을 점검하고 있습니다.<br>잠시 후 다시 방문해 주세요.</p>
<p style="margin:20px 0 0;font-size:13px;color:#6b6b6b">문의 ${escapeHtml(contact.phone)} · ${escapeHtml(contact.email)}</p>
</div></main></body></html>`;
}

export function accessFormHtml(error: boolean) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>운영자 확인</title></head>
<body style="font-family:sans-serif;background:#f4f3ef;display:flex;justify-content:center;padding-top:15vh">
<form method="post" style="background:#fff;padding:24px;border-radius:8px;display:grid;gap:12px;width:280px">
<strong style="color:#0f3025">운영자 확인</strong>
${error ? '<p style="margin:0;color:#b91c1c;font-size:13px">확인하지 못했습니다.</p>' : ""}
<input name="key" type="password" autocomplete="off" required style="height:40px;padding:0 10px">
<button style="height:40px;background:#0f3025;color:#fff;border:0;border-radius:6px">확인</button>
</form></body></html>`;
}
