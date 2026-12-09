import { withUser, type User } from "./auth";
import { AdminError, adminScope, type AdminScope } from "./admin";

type Handler<C> = (req: Request, user: User, scope: AdminScope, ctx: C) => Promise<Response> | Response;

/** Route wrapper: signed in + admin scope; AdminError becomes a JSON error with its status. */
export function withAdmin<C = unknown>(handler: Handler<C>) {
  return withUser<C>(async (req, user, ctx) => {
    const scope = await adminScope(user);
    if (!scope) return Response.json({ error: "You don't have admin access." }, { status: 403 });
    try { return await handler(req, user, scope, ctx); }
    catch (e) {
      if (e instanceof AdminError) return Response.json({ error: e.message }, { status: e.status });
      throw e;
    }
  });
}

export const body = async (req: Request) => (await req.json().catch(() => ({}))) as Record<string, unknown>;
