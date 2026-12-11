import { dismissVideoAlert, AdminError } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ userId: string; videoId: string }> };

/** POST /api/admin/videos/:userId/:videoId/dismiss — hide this failure from the dashboard alerts. */
export const POST = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  const { userId, videoId } = await ctx.params;
  const id = safeId(videoId);
  if (!id) throw new AdminError("Video not found.", 404);
  await dismissVideoAlert(user, scope, userId, id, req);
  return Response.json({ ok: true });
});
