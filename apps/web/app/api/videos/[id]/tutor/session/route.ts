import { withUser } from "@/lib/server/auth";
import { getJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";
import { startTutorSession } from "@/lib/server/tutor";

export const runtime = "nodejs";

/** POST /api/videos/:id/tutor/session {sceneIdx, t} — mint a single-use Gemini Live token grounded in this video. */
export const POST = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  const job = id && await getJob(user.id, id);
  if (!id || !job) return Response.json({ error: "Not found" }, { status: 404 });
  return startTutorSession(user.id, id, job, (await req.json().catch(() => null)) ?? {});
});
