import { NextResponse } from "next/server";

// Edge-compatible base64url JSON parser
function parseTokenPayload(token) {
  try {
    if (!token) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = atob(base64);
    const payload = JSON.parse(jsonPayload);
    if (payload.exp < Date.now()) return null; // Expired
    return payload;
  } catch (e) {
    return null;
  }
}

export function proxy(request) {
  const { pathname } = request.nextUrl;

  // Public files, static folders, api/auth, api/health, api/backup/export, Android APK downloads, PWA manifest, service worker
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/health") ||
    pathname.startsWith("/api/backup/export") ||
    pathname.startsWith("/api/download-apk") ||
    pathname.startsWith("/downloads/") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.json" ||
    pathname === "/sw.js"
  ) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get("pademco_session")?.value;
  const user = parseTokenPayload(sessionCookie);

  // If not logged in and not on login or register pages, redirect to login
  if (!user && pathname !== "/login" && pathname !== "/register") {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // If logged in and on login page, redirect to home
  if (user && pathname === "/login") {
    const homeUrl = new URL("/", request.url);
    return NextResponse.redirect(homeUrl);
  }

  // Role-based authorization checks
  if (user) {
    // 0. Developer Command Center: strictly DEVELOPER only
    if (pathname.startsWith("/developer") && user.role !== "DEVELOPER") {
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }

    // DEVELOPER has unrestricted diagnostic & support access across all portals
    if (user.role === "DEVELOPER") {
      return NextResponse.next();
    }

    // 1. Settings & User Management: ADMIN full access, BOOKKEEPER limited
    if (
      (pathname.startsWith("/settings") || pathname.startsWith("/users")) &&
      user.role !== "ADMIN" && user.role !== "BOOKKEEPER"
    ) {
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }

    // 2. Reports: ADMIN, BOOKKEEPER, CASHIER, AGENT, and MANAGER access
    if (pathname.startsWith("/reports") && !["ADMIN", "BOOKKEEPER", "CASHIER", "AGENT", "MANAGER"].includes(user.role)) {
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }

    // 3. Manager allowed routes: /, /bookkeeper, /reports, /profile. Restrict manager from operational mutation routes.
    const managerRestrictedRoutes = ["/payments", "/bookings", "/offices", "/airlines", "/employees", "/audit", "/commissions", "/settings"];
    if (user.role === "MANAGER" && managerRestrictedRoutes.some(route => pathname.startsWith(route))) {
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }

    // 4. Viewer-restricted staff routes
    const staffOnlyRoutes = ["/payments", "/bookings", "/offices", "/airlines", "/employees", "/audit", "/bookkeeper", "/commissions"];
    if (
      staffOnlyRoutes.some((route) => pathname.startsWith(route)) &&
      user.role === "VIEWER"
    ) {
      if (pathname.startsWith("/payments/receipt/")) {
        return NextResponse.next();
      }
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api/auth|api/health|api/backup/export|api/download-apk|downloads/|_next/|static/|manifest.json|sw.js|[\\w-]+\\.\\w+).*)",
  ],
};
