import { NextResponse, type NextRequest } from "next/server";

/**
 * Block cross-site writes to the API. Route handlers have no built-in CSRF protection, and
 * req.json() parses "simple" (no-preflight) bodies, so any page the user visits could otherwise
 * start paid jobs or replace the cloned voice. Same-origin browser calls and non-browser
 * clients (curl, run_draft.sh: no Origin / Sec-Fetch-Site) pass.
 */
export function proxy(req: NextRequest) {
  // Session mode: cheap early 401 for API calls without a session (route handlers still verify it).
  if (process.env.AUTH_MODE === "session" && !PUBLIC.has(req.nextUrl.pathname) && !req.nextUrl.pathname.startsWith("/api/share/")
      && !req.cookies.get("nb_session") && !req.headers.get("authorization")) {
    return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return NextResponse.next();
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return forbidden();
  const origin = req.headers.get("origin");
  if (origin) {
    let host: string | null = null;
    try { host = new URL(origin).host; } catch { /* "null" or malformed */ }
    const allowed = (process.env.APP_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (host !== req.headers.get("host") && !allowed.includes(origin)) return forbidden();
  }
  return NextResponse.next();
}

/** API paths reachable without a session (health checks; future login/signup routes go here). /api/share/* (student lesson links) is public too. */
const PUBLIC = new Set(["/api/health"]);

function forbidden() {
  return NextResponse.json({ error: "Cross-site requests are not allowed." }, { status: 403 });
}

export const config = { matcher: "/api/:path*" };
