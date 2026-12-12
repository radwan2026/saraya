import { NextResponse, type NextRequest } from "next/server";

/**
 * - Exposes the current path to server components (for login redirects).
 * - CSRF defence for the REST API: cookie-authenticated mutating requests must be same-origin.
 *   (Bearer-token API clients are not exposed to CSRF.)
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const hasBearer = req.headers.get("authorization")?.startsWith("Bearer ");
    const origin = req.headers.get("origin");
    if (!hasBearer && origin && new URL(origin).host !== req.headers.get("host")) {
      return NextResponse.json({ error: { code: "FORBIDDEN", message: "Cross-origin request blocked" } }, { status: 403 });
    }
  }
  const headers = new Headers(req.headers);
  headers.set("x-okaz-path", pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|media/|icons/|favicon|sw.js|manifest).*)"] };
