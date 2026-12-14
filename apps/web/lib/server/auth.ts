/**
 * Who is making this request.
 *  - AUTH_MODE=demo: every request resolves to one seeded demo user (local testing; a platform admin so /admin works).
 *  - AUTH_MODE=session: the `nb_session` cookie (or a Bearer token) is looked up in `sessions` by its SHA-256 hash.
 * Sessions are issued by /api/auth/session after a Clerk sign-in, see accounts.ts.
 * Data code only ever sees `User`, so switching modes touches nothing else.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "./db";
import { env } from "./env";

export type User = {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  avatarUrl: string | null;
  isDemo: boolean;
  role: string;
  platformRole: string | null;
  status: string;
  board: string | null;
  grades: number[] | null;
  /** Competitive exams a student studies for. Null until they've been asked. */
  exams: string[] | null;
  studentCode: string | null;
  /** Null until they've said who they are at /welcome. */
  profileCompletedAt: Date | null;
};
export const SESSION_COOKIE = "nb_session";

/** Voice cloning is held back from end users for now: only platform admins can record, build or narrate with a cloned voice. */
export const canCloneVoice = (user: Pick<User, "platformRole">) => user.platformRole === "admin";

/** Route wrapper for the voice-cloning endpoints: signed in and allowed to clone. */
export function withCloneAccess<C = unknown>(handler: Handler<C>) {
  return withUser<C>((req, user, ctx) => canCloneVoice(user)
    ? handler(req, user, ctx)
    : Response.json({ ok: false, error: "Voice cloning isn't available on your account.", reason: "Voice cloning isn't available on your account." }, { status: 403 }));
}

export class AuthError extends Error { constructor(msg: string, public status = 401) { super(msg); } }

const userCols = {
  id: schema.users.id, email: schema.users.email, phone: schema.users.phone, name: schema.users.name, avatarUrl: schema.users.avatarUrl,
  isDemo: schema.users.isDemo, role: schema.users.role, platformRole: schema.users.platformRole, status: schema.users.status,
  board: schema.users.board, grades: schema.users.grades, exams: schema.users.exams, studentCode: schema.users.studentCode, profileCompletedAt: schema.users.profileCompletedAt,
};

let demoId: string | null = null;

export async function ensureDemoUser(): Promise<User> {
  if (demoId) {
    // Read each time: the name, board and classes can be edited in Settings.
    const [user] = await db().select(userCols).from(schema.users).where(eq(schema.users.id, demoId)).limit(1);
    if (user) return user;
  }
  const email = env().DEMO_USER_EMAIL;
  // The demo user administers the local demo only; seeding a session-mode database never creates an admin.
  const platformRole = env().AUTH_MODE === "demo" ? "admin" : null;
  const [row] = await db().insert(schema.users)
    .values({ email, name: "Demo user", authProvider: "demo", isDemo: true, platformRole, profileCompletedAt: new Date() })
    .onConflictDoUpdate({ target: schema.users.email, set: { isDemo: true, ...(platformRole ? { platformRole } : {}) } })
    .returning(userCols);
  const [m] = await db().select().from(schema.orgMembers).where(eq(schema.orgMembers.userId, row.id)).limit(1);
  if (!m) {
    const [org] = await db().insert(schema.organizations).values({ name: "Demo workspace", kind: "personal", createdBy: row.id }).returning();
    await db().insert(schema.orgMembers).values({ orgId: org.id, userId: row.id, role: "owner" });
  }
  demoId = row.id;
  return row;
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function cookie(req: Request, name: string) {
  const m = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

const TOUCH_MS = 5 * 60_000;

/** Resolve a raw session token to its user. Refreshes last-seen and slides the expiry at most every few minutes. */
export async function userForToken(token: string | null): Promise<User> {
  if (!token) throw new AuthError("Sign in to continue.");
  const now = new Date();
  const [row] = await db().select({ ...userCols, sessionId: schema.sessions.id, lastUsedAt: schema.sessions.lastUsedAt, expiresAt: schema.sessions.expiresAt })
    .from(schema.sessions).innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, hashToken(token)), gt(schema.sessions.expiresAt, now)))
    .limit(1);
  if (!row) throw new AuthError("Your session has expired. Sign in again.");
  if (row.status !== "active") throw new AuthError("This account is suspended. Contact your administrator.", 403);
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_MS) {
    const days = env().SESSION_DAYS;
    const slide = row.expiresAt.getTime() - now.getTime() < (days * 86_400_000) / 2;
    await db().update(schema.sessions)
      .set({ lastUsedAt: now, ...(slide ? { expiresAt: new Date(now.getTime() + days * 86_400_000) } : {}) })
      .where(eq(schema.sessions.id, row.sessionId)).catch(() => {});
    await db().update(schema.users).set({ lastSeenAt: now }).where(eq(schema.users.id, row.id)).catch(() => {});
  }
  const { sessionId: _s, lastUsedAt: _l, expiresAt: _e, ...user } = row;
  return user;
}

export function sessionToken(req: Request) {
  return cookie(req, SESSION_COOKIE) ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
}

export async function getCurrentUser(req: Request): Promise<User> {
  if (env().AUTH_MODE === "demo") return ensureDemoUser();
  return userForToken(sessionToken(req));
}

/** For server components and layouts: the signed-in user, or null. */
export async function currentUserFromCookies(): Promise<User | null> {
  if (env().AUTH_MODE === "demo") return ensureDemoUser();
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  try { return await userForToken(token); } catch { return null; }
}

/** Create a session row and return the raw token (only its hash is stored). */
export async function createSession(userId: string, req: Request, method: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + env().SESSION_DAYS * 86_400_000);
  await db().insert(schema.sessions).values({
    userId, tokenHash: hashToken(token), method, expiresAt, lastUsedAt: new Date(),
    userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null, ip: clientIp(req),
  });
  await db().update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, userId));
  return { token, expiresAt };
}

export function sessionCookie(token: string, expiresAt: Date) {
  const secure = env().NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure}; Expires=${expiresAt.toUTCString()}`;
}

/** Carries a student invite token through sign-in so the new account claims that lesson. 30 minutes. */
export const CLAIM_COOKIE = "nb_claim";
export function claimCookie(token: string | null) {
  const secure = env().NODE_ENV === "production" ? "; Secure" : "";
  return token ? `${CLAIM_COOKIE}=${token}; Path=/api/auth; HttpOnly; SameSite=Lax${secure}; Max-Age=1800`
    : `${CLAIM_COOKIE}=; Path=/api/auth; HttpOnly; SameSite=Lax${secure}; Max-Age=0`;
}

export function clearSessionCookie() {
  const secure = env().NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=0`;
}

export async function destroySession(token: string | null) {
  if (token) await db().delete(schema.sessions).where(eq(schema.sessions.tokenHash, hashToken(token)));
}

/** Where an account goes before anything else when its profile isn't filled in yet. */
export const welcomePath = (next?: string | null) => `/welcome${next ? `?next=${encodeURIComponent(next)}` : ""}`;

type Handler<C> = (req: Request, user: User, ctx: C) => Promise<Response> | Response;

/** Wrap a route handler so it receives the current user; unauthenticated requests get 401, suspended accounts 403. */
export function withUser<C = unknown>(handler: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    let user: User;
    try { user = await getCurrentUser(req); }
    catch (e) {
      if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
      console.error("[auth] could not resolve user:", e);
      return Response.json({ error: "The server could not reach its database." }, { status: 503 });
    }
    return handler(req, user, ctx);
  };
}

/** Teacher workspace endpoints (lessons, branding, exports, voice recording, student list). Student accounts get 403. */
export function withTeacher<C = unknown>(handler: Handler<C>) {
  return withUser<C>((req, user, ctx) => user.role === "student"
    ? Response.json({ error: "This is only available to teacher accounts." }, { status: 403 })
    : handler(req, user, ctx));
}
