import { NextResponse, type NextRequest } from "next/server";

/**
 * Block cross-site writes to the API. Route handlers have no built-in CSRF protection, and
 * req.json() parses "simple" (no-preflight) bodies, so any page the user visits could otherwise
 * start paid jobs or replace the cloned voice. Same-origin browser calls and non-browser
 * clients (curl, run_draft.sh: no Origin / Sec-Fetch-Site) pass.
 */
export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const signedOut = process.env.AUTH_MODE === "session" && !req.cookies.get("nb_session") && !req.headers.get("authorization");
  if (!path.startsWith("/api/")) {
    // Pages: send signed-out visitors to sign-in (a cookie that has expired is caught by the app's first API call).
    if (signedOut && !PUBLIC_PAGES.has(path) && !path.startsWith("/l/")) {
      const to = req.nextUrl.clone();
      to.pathname = "/login";
      to.search = path === "/app" ? "" : `?next=${encodeURIComponent(path + req.nextUrl.search)}`;
      return NextResponse.redirect(to);
    }
    return NextResponse.next();
  }
  // Session mode: cheap early 401 for API calls without a session (route handlers still verify it).
  if (signedOut && !PUBLIC.has(path) && !path.startsWith("/api/share/")) {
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

/** API paths reachable without a session. /api/share/* (student lesson links) is public too. */
const PUBLIC = new Set(["/api/health", "/api/auth/config", "/api/auth/session", "/api/auth/dev"]);
/** Pages reachable without a session (plus /l/* student lesson links). */
const PUBLIC_PAGES = new Set(["/", "/login", "/privacy", "/terms", "/apple-icon"]); // apple-icon: generated PNG, no extension in its URL

function forbidden() {
  return NextResponse.json({ error: "Cross-site requests are not allowed." }, { status: 403 });
}

export const config = {
  // Everything except Next's assets and files with an extension (icons, images, fonts).
  matcher: ["/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)"],
};
