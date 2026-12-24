import { NextResponse, type NextRequest } from "next/server";

function applyNoCacheHeaders(response: NextResponse) {
  response.headers.set(
    "Cache-Control",
    "private, no-store, no-cache, must-revalidate, max-age=0"
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

/**
 * Per-tab session isolation mode:
 * Standard browser cookies are profile-scoped and cannot distinguish Tab 1 (Customer)
 * from Tab 2 (Seller). Therefore, middleware strictly enforces no-cache headers on
 * protected and auth pages, while each tab authenticates via its own isolated
 * window.sessionStorage JWT verified against Supabase Auth + Postgres RLS.
 */
export async function updateSession(request: NextRequest) {
  const response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;

  const isProtectedOrAuth =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/orders") ||
    pathname.startsWith("/checkout") ||
    pathname === "/login" ||
    pathname === "/register";

  if (isProtectedOrAuth) {
    applyNoCacheHeaders(response);
  }

  return response;
}
