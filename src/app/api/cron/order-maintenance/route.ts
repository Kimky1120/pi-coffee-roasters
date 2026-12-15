import { timingSafeEqual } from "node:crypto";
import { runOrderMaintenance } from "@/lib/orders/maintenance";

// For a scheduler (e.g. Vercel Cron sends "Authorization: Bearer $CRON_SECRET").
// Disabled unless CRON_SECRET is set. Not registered anywhere yet.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return Response.json({ message: "Not configured." }, { status: 503 });
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return Response.json({ message: "Unauthorized." }, { status: 401 });
  }
  try {
    return Response.json(await runOrderMaintenance());
  } catch {
    return Response.json({ message: "Maintenance failed." }, { status: 500 });
  }
}
