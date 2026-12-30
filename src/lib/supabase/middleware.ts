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
 * protected, auth, and private API routes, while leaving public catalog/static assets
 * free to use safe revalidating cache headers.
 */
export async function updateSession(request: NextRequest) {
  const response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;

  const isPublicApi =
    pathname === "/api/catalog" ||
    pathname === "/api/health/supabase" ||
    pathname === "/api/payments/config";

  const isProtectedOrAuth =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/orders") ||
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/cart") ||
    pathname.startsWith("/wishlist") ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    (pathname.startsWith("/api/") && !isPublicApi);

  if (isProtectedOrAuth) {
    applyNoCacheHeaders(response);
  }

  return response;
}
