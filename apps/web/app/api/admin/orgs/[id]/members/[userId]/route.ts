import { removeMember, setMemberRole } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; userId: string }> };

/** PATCH /api/admin/orgs/:id/members/:userId — {role: owner|admin|teacher|student} */
export const PATCH = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  const { id, userId } = await ctx.params;
  await setMemberRole(user, scope, id, userId, (await body(req)).role, req);
  return Response.json({ ok: true });
});

/** DELETE /api/admin/orgs/:id/members/:userId — remove from the organization (the account stays). */
export const DELETE = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  const { id, userId } = await ctx.params;
  await removeMember(user, scope, id, userId, req);
  return Response.json({ ok: true });
});
