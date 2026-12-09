import { createClerkClient } from "@clerk/backend";
import { normalizeEmail, normalizePhone, type Identity } from "./accounts";
import { AuthError } from "./auth";
import { env } from "./env";

export async function verifyClerkSignIn(req: Request) {
  const { CLERK_PUBLISHABLE_KEY: publishableKey, CLERK_SECRET_KEY: secretKey, APP_ORIGINS } = env();
  if (!publishableKey || !secretKey) throw new AuthError("Sign-in is not configured on this server.");

  const origin = req.headers.get("origin");
  const allowedOrigins = APP_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean);
  if (!origin || (origin !== new URL(req.url).origin && !allowedOrigins.includes(origin))) {
    throw new AuthError("Sign-in must start from this site.", 403);
  }

  const clerk = createClerkClient({ publishableKey, secretKey });
  const state = await clerk.authenticateRequest(req, { acceptsToken: "session_token", authorizedParties: [origin] });
  const auth = state.toAuth();
  if (!auth?.isAuthenticated || auth.actor) throw new AuthError("That sign-in could not be verified. Try again.");

  const session = await clerk.sessions.getSession(auth.sessionId);
  if (session.userId !== auth.userId || session.status !== "active" || session.actor) {
    throw new AuthError("That sign-in has ended. Sign in again.");
  }
  if (Date.now() - session.createdAt > 10 * 60_000) {
    throw new AuthError("That sign-in is too old. Sign in again.");
  }

  const user = await clerk.users.getUser(auth.userId);
  if (user.banned || user.locked || user.deprovisioned) throw new AuthError("This account is unavailable. Contact your administrator.", 403);
  const email = user.primaryEmailAddress;
  const phone = user.primaryPhoneNumber;
  const identity: Identity = {
    provider: "clerk",
    subject: user.id,
    legacyFirebaseUid: user.externalId ?? undefined,
    method: "clerk",
    email: email?.verification?.status === "verified" ? normalizeEmail(email.emailAddress) : null,
    phone: phone?.verification?.status === "verified" ? normalizePhone(phone.phoneNumber) : null,
    name: [user.firstName, user.lastName].filter(Boolean).join(" ").slice(0, 120) || null,
    avatarUrl: user.hasImage && user.imageUrl.startsWith("https://") ? user.imageUrl : null,
  };
  if (!identity.email && !identity.phone) throw new AuthError("Verify your email or phone number before signing in.");

  return { identity, endClerkSession: () => clerk.sessions.revokeSession(session.id) };
}
