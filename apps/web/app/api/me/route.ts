import { withUser } from "@/lib/server/auth";
import { env } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/me — the signed-in user (the demo user while AUTH_MODE=demo). */
export const GET = withUser((_req, user) => Response.json({ user, authMode: env().AUTH_MODE }));
