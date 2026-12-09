import { revokeInvite } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/admin/invites/:id — revoke an open invite. */
export const DELETE = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  await revokeInvite(user, scope, (await ctx.params).id, req);
  return Response.json({ ok: true });
});
