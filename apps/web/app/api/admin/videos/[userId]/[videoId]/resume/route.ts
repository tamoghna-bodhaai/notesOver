import { adminResumeVideo, AdminError } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ userId: string; videoId: string }> };

/** POST /api/admin/videos/:userId/:videoId/resume — restart a failed or stuck video for its owner (no credit used). */
export const POST = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  const { userId, videoId } = await ctx.params;
  const id = safeId(videoId);
  if (!id) throw new AdminError("Video not found.", 404);
  await adminResumeVideo(user, scope, userId, id, req);
  return Response.json({ ok: true }, { status: 202 });
});
