import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONFIG } from "@/constants/site";
import {
  accessFormHtml,
  createBypassToken,
  getBypassSecret,
  isMaintenanceEnabled,
  isReviewModeEnabled,
  isReviewRestrictedPath,
  isValidAccessKey,
  isValidBypassToken,
  MAINTENANCE_ACCESS_PATH,
  MAINTENANCE_BYPASS_COOKIE,
  MAINTENANCE_BYPASS_TTL_SECONDS,
  MAINTENANCE_EXIT_PATH,
  maintenancePageHtml,
  reviewPageHtml,
} from "@/lib/maintenance";
import { updateSession } from "@/lib/supabase/proxy";

const CANONICAL_ORIGIN = "https://www.pi-coffeeroasters.com";
const ALTERNATE_HOSTS = new Set([
  "pi-coffee-roasters.vercel.app",
  "pi-coffeeroasters.com",
]);

export async function proxy(request: NextRequest) {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = (forwardedHost ?? request.headers.get("host") ?? "")
    .split(":")[0]
    .toLowerCase();

  if (ALTERNATE_HOSTS.has(host)) {
    const destination = new URL(
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
      CANONICAL_ORIGIN,
    );
    return NextResponse.redirect(destination, 308);
  }

  const review = isReviewModeEnabled();
  if (review || isMaintenanceEnabled()) {
    const blocked = await handleMaintenance(request, review);
    if (blocked) return blocked;
  }

  return updateSession(request);
}

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function html(body: string, status: number, extra: Record<string, string> = {}) {
  return new NextResponse(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE, ...extra },
  });
}

/**
 * Returns a response when the request must not reach the app, or null when a
 * verified operator may pass. While blocked, no Supabase session refresh runs,
 * so nothing is written through this deployment. Toss webhooks get 503 and are
 * re-sent by Toss (up to 7 times over about 3 days 19 hours).
 * In review mode only ordering, payment and signup paths are blocked.
 */
async function handleMaintenance(
  request: NextRequest,
  review: boolean,
): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  const secret = getBypassSecret();
  const secure = request.nextUrl.protocol === "https:";

  if (pathname === MAINTENANCE_ACCESS_PATH) {
    if (!secret) return html(maintenancePageHtml(SITE_CONFIG.contact), 503, { "Retry-After": "1800" });
    if (request.method !== "POST") return html(accessFormHtml(false), 200);
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) return html(accessFormHtml(true), 403);
    const form = await request.formData().catch(() => null);
    const key = String(form?.get("key") ?? "");
    if (!(await isValidAccessKey(secret, key))) return html(accessFormHtml(true), 403);
    const response = NextResponse.redirect(new URL("/", request.nextUrl.origin), 303);
    response.cookies.set(MAINTENANCE_BYPASS_COOKIE, await createBypassToken(secret), {
      httpOnly: true,
      secure,
      sameSite: "strict",
      path: "/",
      maxAge: MAINTENANCE_BYPASS_TTL_SECONDS,
    });
    return response;
  }

  if (pathname === MAINTENANCE_EXIT_PATH) {
    const response = NextResponse.redirect(new URL("/", request.nextUrl.origin), 303);
    response.cookies.delete(MAINTENANCE_BYPASS_COOKIE);
    return response;
  }

  if (review && !isReviewRestrictedPath(pathname)) return null;

  if (secret && (await isValidBypassToken(secret, request.cookies.get(MAINTENANCE_BYPASS_COOKIE)?.value))) {
    return null;
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      {
        message: review
          ? "온라인 주문을 준비하고 있습니다."
          : "서비스 점검 중입니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 503, headers: { "Retry-After": "1800", ...NO_STORE } },
    );
  }
  const page = review ? reviewPageHtml : maintenancePageHtml;
  return html(page(SITE_CONFIG.contact), 503, { "Retry-After": "1800" });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)",
  ],
};
