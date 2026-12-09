import { createInvites, listInvites } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/invites?all=1 — open invites (or all, including accepted and revoked). */
export const GET = withAdmin(async (req, _user, scope) => Response.json({ invites: await listInvites(scope, { all: new URL(req.url).searchParams.get("all") === "1" }) }));

/** POST /api/admin/invites — {contacts: "a@x.com, +9198…", role, orgId?, days?} */
export const POST = withAdmin(async (req, user, scope) => Response.json(await createInvites(user, scope, await body(req), req), { status: 201 }));
