import { claimCookie, CLAIM_COOKIE, cookie, AuthError, clearSessionCookie, createSession, destroySession, sessionCookie, sessionToken, userForToken, clientIp } from "@/lib/server/auth";
import { signInWithIdentity, SignInError } from "@/lib/server/accounts";
import { audit } from "@/lib/server/audit";
import { env } from "@/lib/server/env";
import { verifyClerkSignIn } from "@/lib/server/clerk";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Exchange a fresh Clerk session token for a xplAIn session cookie. */
export async function POST(req: Request) {
  if (env().AUTH_MODE !== "session") return Response.json({ error: "Sign-in is turned off on this server (AUTH_MODE=demo)." }, { status: 400 });
  if (!(await rateLimit(clientIp(req) ?? "unknown", "sign-in", 30, 600))) return Response.json({ error: "Too many sign-in attempts. Wait a few minutes and try again." }, { status: 429 });
  const bearer = req.headers.get("authorization");
  if (!bearer || bearer.length > 8192 || !/^Bearer \S+$/i.test(bearer)) {
    return Response.json({ error: "Missing sign-in token." }, { status: 400 });
  }
  try {
    const { identity, endClerkSession } = await verifyClerkSignIn(req);
    const { userId, created, claimed, needsProfile } = await signInWithIdentity(identity, req, cookie(req, CLAIM_COOKIE));
    // A Clerk session must not silently sign the user back in after local logout or admin revocation.
    await endClerkSession();
    const { token, expiresAt } = await createSession(userId, req, identity.method);
    const headers = new Headers();
    headers.append("set-cookie", sessionCookie(token, expiresAt));
    headers.append("set-cookie", claimCookie(null));
    return Response.json({ ok: true, created, needsProfile, destination: claimed ? `/s/lessons/${claimed}` : undefined }, { headers });
  } catch (e) {
    if (e instanceof AuthError || e instanceof SignInError) return Response.json({ error: e.message }, { status: e.status });
    console.error("[auth] sign-in failed", e);
    return Response.json({ error: "Sign-in failed on our side. Try again in a minute." }, { status: 500 });
  }
}

/** DELETE /api/auth/session — sign out this browser. */
export async function DELETE(req: Request) {
  const token = sessionToken(req);
  const user = await userForToken(token).catch(() => null);
  await destroySession(token).catch(() => {});
  if (user) await audit({ actorId: user.id, action: "auth.sign_out", targetType: "user", targetId: user.id, req });
  return Response.json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
}
