/**
 * Who is making this request. AUTH_MODE=demo resolves every request to one seeded demo user (local testing).
 * AUTH_MODE=session reads the `nb_session` cookie against the sessions table; login/signup routes that issue
 * that cookie are a later milestone. Data code only ever sees `User`, so switching modes touches nothing else.
 */
import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "./db";
import { env } from "./env";

export type User = { id: string; email: string; name: string | null; isDemo: boolean };
export const SESSION_COOKIE = "nb_session";

export class AuthError extends Error { status = 401; }

let demo: User | null = null;

export async function ensureDemoUser(): Promise<User> {
  if (demo) return demo;
  const email = env().DEMO_USER_EMAIL;
  const [row] = await db().insert(schema.users)
    .values({ email, name: "Demo user", authProvider: "demo", isDemo: true })
    .onConflictDoUpdate({ target: schema.users.email, set: { isDemo: true } })
    .returning();
  demo = { id: row.id, email: row.email, name: row.name, isDemo: true };
  return demo;
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

function cookie(req: Request, name: string) {
  const m = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export async function getCurrentUser(req: Request): Promise<User> {
  if (env().AUTH_MODE === "demo") return ensureDemoUser();
  const token = cookie(req, SESSION_COOKIE) ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  if (!token) throw new AuthError("Sign in to continue.");
  const [row] = await db().select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, isDemo: schema.users.isDemo })
    .from(schema.sessions).innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, hashToken(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) throw new AuthError("Your session has expired. Sign in again.");
  return row;
}

type Handler<C> = (req: Request, user: User, ctx: C) => Promise<Response> | Response;

/** Wrap a route handler so it receives the current user; unauthenticated requests get 401. */
export function withUser<C = unknown>(handler: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    let user: User;
    try { user = await getCurrentUser(req); }
    catch (e) {
      if (e instanceof AuthError) return Response.json({ error: e.message }, { status: 401 });
      console.error("[auth] could not resolve user:", e);
      return Response.json({ error: "The server could not reach its database." }, { status: 503 });
    }
    return handler(req, user, ctx);
  };
}
