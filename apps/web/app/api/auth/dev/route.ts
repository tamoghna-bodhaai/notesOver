import { clientIp, createSession, sessionCookie } from "@/lib/server/auth";
import { normalizeEmail, normalizePhone, signInWithIdentity, SignInError } from "@/lib/server/accounts";
import { env } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/dev — {email | phone, name?}. Local testing only (DEV_LOGIN=1, never in production):
 * signs in as that identity without Clerk, going through the same invite / signup rules.
 */
export async function POST(req: Request) {
  const e = env();
  if (e.DEV_LOGIN !== "1" || e.NODE_ENV === "production" || e.AUTH_MODE !== "session") return Response.json({ error: "Not found" }, { status: 404 });
  const host = new URL(req.url).hostname;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) return Response.json({ error: "Dev sign-in works on localhost only." }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const email = normalizeEmail(b.email);
  const phone = email ? null : normalizePhone(b.phone);
  if (!email && !phone) return Response.json({ error: "Enter an email or a phone number." }, { status: 400 });
  try {
    const { userId, created } = await signInWithIdentity({ provider: "dev", subject: (email ?? phone)!, method: "dev", email, phone, name: typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : null, avatarUrl: null }, req);
    const { token, expiresAt } = await createSession(userId, req, "dev");
    console.log(`[auth] dev sign-in ${email ?? phone} from ${clientIp(req) ?? "local"}`);
    return Response.json({ ok: true, created }, { headers: { "set-cookie": sessionCookie(token, expiresAt) } });
  } catch (err) {
    if (err instanceof SignInError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
