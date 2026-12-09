import { orgDetail, updateOrg } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = withAdmin<Ctx>(async (_req, _user, scope, ctx) => Response.json(await orgDetail(scope, (await ctx.params).id)));

/** PATCH /api/admin/orgs/:id — {name?, limits?} (limits: platform admins). */
export const PATCH = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  await updateOrg(user, scope, (await ctx.params).id, await body(req), req);
  return Response.json({ ok: true });
});
