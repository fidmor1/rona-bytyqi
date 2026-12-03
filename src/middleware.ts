import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";
import { refreshSession } from "@/lib/supabase/middleware";

/**
 * - Adds the locale prefix (/en, /sq) to storefront URLs, chosen from the
 *   saved preference or the browser's Accept-Language.
 * - Refreshes the Supabase session cookie.
 * - Sends signed-out visitors of /admin to the admin login (roles are
 *   enforced again server-side in every admin page and action).
 */
function preferredLocale(req: NextRequest): string {
  const saved = req.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  const accept = req.headers.get("accept-language") ?? "";
  return /(^|,)\s*sq\b/i.test(accept) ? "sq" : defaultLocale;
}

export async function middleware(req: NextRequest) {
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
