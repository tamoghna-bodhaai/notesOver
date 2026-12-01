import { withUser } from "@/lib/server/auth";
import { getJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";
import * as storage from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/videos/:id/file — final MP4. Redirects to a short-lived presigned URL (the bucket serves Range
 * requests); ?download=name forces a save. Set VIDEO_PROXY=1 to stream through the app instead.
 */
export const GET = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  const job = id ? await getJob(user.id, id) : null;
  if (!job?.finalKey) return new Response("Not found", { status: 404 });
  const dl = new URL(req.url).searchParams.get("download");
  if (process.env.VIDEO_PROXY === "1" && !dl) return storage.serve(req, job.finalKey, "video/mp4");
  const url = await storage.presignGet(job.finalKey, { contentType: "video/mp4", download: dl ? `${dl}.mp4` : undefined });
  return Response.redirect(url, 302);
});
