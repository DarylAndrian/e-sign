import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/auth";

/**
 * Admin-only areas: the dashboard pages, the document management API and raw
 * file serving. Signatories never hit these; they use /sign/* and /api/sign/*,
 * which are protected by the per-link password session instead.
 */
export async function middleware(request: NextRequest) {
  const authenticated = await verifyAdminSessionToken(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
  if (authenticated) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/admin/:path*", "/api/documents/:path*", "/api/uploads/:path*"],
};
