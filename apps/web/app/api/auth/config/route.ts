import { env } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/auth/config — public sign-in settings for the login page (served at runtime, so no rebuild per environment). */
export function GET() {
  const e = env();
  const clerk = e.AUTH_MODE === "session" && e.CLERK_PUBLISHABLE_KEY && e.CLERK_SECRET_KEY
    ? { publishableKey: e.CLERK_PUBLISHABLE_KEY }
    : null;
  return Response.json({ authMode: e.AUTH_MODE, clerk, devLogin: e.DEV_LOGIN === "1" && e.NODE_ENV !== "production", signupMode: e.SIGNUP_MODE });
}
