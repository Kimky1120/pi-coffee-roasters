import "server-only";

// Order notification email settings. RESEND_API_KEY must be a dedicated
// "sending access" key restricted to send.pi-coffeeroasters.com, separate from
// the key Supabase Auth uses as its SMTP password.
export function getEmailConfig() {
  const testRecipients = (process.env.EMAIL_TEST_RECIPIENTS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return {
    apiKey: process.env.RESEND_API_KEY ?? "",
    from:
      process.env.ORDER_EMAIL_FROM ??
      "파이커피로스터스 <noreply@send.pi-coffeeroasters.com>",
    adminRecipient: (process.env.ORDER_ADMIN_EMAIL ?? "").trim().toLowerCase() || null,
    testRecipients,
  };
}
