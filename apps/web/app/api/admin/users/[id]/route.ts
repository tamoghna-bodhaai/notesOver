import { deleteUser, updateUser, userDetail } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** GET /api/admin/users/:id — profile, organizations, limits, usage, jobs, sessions, activity. */
export const GET = withAdmin<Ctx>(async (_req, _user, scope, ctx) => Response.json(await userDetail(scope, (await ctx.params).id)));

/** PATCH /api/admin/users/:id — {name?, status?: active|suspended, platformRole?: admin|null, limits?: {monthlyVideos, monthlyUsd}|null} */
export const PATCH = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  await updateUser(user, scope, (await ctx.params).id, await body(req), req);
  return Response.json({ ok: true });
});

/** DELETE /api/admin/users/:id — delete the account and everything it owns (platform admins only). */
export const DELETE = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  await deleteUser(user, scope, (await ctx.params).id, req);
  return Response.json({ ok: true });
});
