import "server-only";

export class EmailSendError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

/** Sends one email through the Resend REST API (no SDK). */
export async function sendResendEmail({
  apiKey,
  from,
  to,
  subject,
  html,
  text,
  idempotencyKey,
}: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      // Resend replays the first result for the same key (24 hours).
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!response.ok) {
    throw new EmailSendError(response.status, String(body.message ?? `HTTP ${response.status}`).slice(0, 300));
  }
  return body.id ?? null;
}
