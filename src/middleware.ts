import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";
import { refreshSession } from "@/lib/supabase/middleware";
import { hasSiteAccess, siteAccessEnabled } from "@/lib/site-access";

/**
 * - Adds the locale prefix (/en, /sq) to storefront URLs, chosen from the
 *   saved preference or the browser's Accept-Language.
 * - Refreshes the Supabase session cookie.
 * - Sends signed-out visitors of /admin to the admin login (roles are
 *   enforced again server-side in every admin page and action).
 * - On private test deployments (SITE_ACCESS_PASSWORD set), asks for the
 *   test-site password first and keeps the site out of search engines.
 */
function preferredLocale(req: NextRequest): string {
  const saved = req.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  const accept = req.headers.get("accept-language") ?? "";
  return /(^|,)\s*sq\b/i.test(accept) ? "sq" : defaultLocale;
}

export async function middleware(req: NextRequest) {
  if (siteAccessEnabled()) {
    if (!hasSiteAccess(req.headers.get("authorization"))) {
      return new NextResponse("This test site is private.", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="RONA BYTYQI test site", charset="UTF-8"', "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" },
      });
    }
    const res = await route(req);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  return route(req);
}

async function route(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/admin")) {
    const { response, userId } = await refreshSession(req, NextResponse.next());
    if (!userId && pathname !== "/admin/login" && !pathname.startsWith("/admin/auth")) {
      const url = req.nextUrl.clone();
      url.pathname = "/admin/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    return response;
  }

  const first = pathname.split("/")[1];
  if (!isLocale(first)) {
    const url = req.nextUrl.clone();
    url.pathname = `/${preferredLocale(req)}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  const { response } = await refreshSession(req, NextResponse.next());
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml)$).*)"],
};
