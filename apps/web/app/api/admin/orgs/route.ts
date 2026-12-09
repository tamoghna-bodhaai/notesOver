import { createOrg, listOrgs } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/orgs?personal=1 — organizations in scope. */
export const GET = withAdmin(async (req, _user, scope) => Response.json({ orgs: await listOrgs(scope, { includePersonal: new URL(req.url).searchParams.get("personal") === "1" }) }));

/** POST /api/admin/orgs — {name, kind: school|institute} (platform admins). */
export const POST = withAdmin(async (req, user, scope) => Response.json({ org: await createOrg(user, scope, await body(req), req) }, { status: 201 }));
