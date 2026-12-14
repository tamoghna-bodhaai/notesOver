import { claimCookie, CLAIM_COOKIE, cookie, clientIp, createSession, sessionCookie } from "@/lib/server/auth";
import { normalizeEmail, normalizePhone, signInWithIdentity, SignInError } from "@/lib/server/accounts";
import { prepareDemoAccount } from "@/lib/server/demoAccounts";
import { devLoginEnabled } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/dev — {email | phone, name?}. Local testing only (DEV_LOGIN=1, never in production):
 * signs in as that identity without Clerk, going through the same invite / signup rules.
 */
export async function POST(req: Request) {
  if (!devLoginEnabled()) return Response.json({ error: "Not found" }, { status: 404 });
  // Defence in depth: the dev scripts bind to 127.0.0.1, but req.url alone can't be trusted (next dev reports
  // localhost even for LAN requests), so the Host header must be a loopback name too.
  const local = (h: string | null) => !!h && ["localhost", "127.0.0.1", "[::1]"].includes(h.replace(/:\d+$/, ""));
  if (!local(new URL(req.url).hostname) || !local(req.headers.get("host"))) return Response.json({ error: "Dev sign-in works on localhost only." }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const email = normalizeEmail(b.email);
  const phone = email ? null : normalizePhone(b.phone);
  if (!email && !phone) return Response.json({ error: "Enter an email or a phone number." }, { status: 400 });
  try {
    const destination = email ? await prepareDemoAccount(email) : undefined;
    const { userId, created, claimed, needsProfile } = await signInWithIdentity({ provider: "dev", subject: (email ?? phone)!, method: "dev", email, phone, name: typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : null, avatarUrl: null }, req, cookie(req, CLAIM_COOKIE));
    const { token, expiresAt } = await createSession(userId, req, "dev");
    console.log(`[auth] dev sign-in ${email ?? phone} from ${clientIp(req) ?? "local"}`);
    const headers = new Headers();
    headers.append("set-cookie", sessionCookie(token, expiresAt));
    headers.append("set-cookie", claimCookie(null));
    return Response.json({ ok: true, created, needsProfile, destination: claimed ? `/s/lessons/${claimed}` : destination }, { headers });
  } catch (err) {
    if (err instanceof SignInError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
