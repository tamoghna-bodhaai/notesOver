import { withTeacher } from "@/lib/server/auth";
import { itemVideoKey } from "@/lib/server/lessons";
import * as storage from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/lessons/:id/items/:itemId/file — the item's MP4 (own or cached from another teacher). */
export const GET = withTeacher<{ params: Promise<{ id: string; itemId: string }> }>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  const key = await itemVideoKey({ userId: user.id, lessonId: id }, itemId).catch(() => null);
  if (!key) return new Response("Not found", { status: 404 });
  if (process.env.VIDEO_PROXY === "1") return storage.serve(req, key, "video/mp4");
  return Response.redirect(await storage.presignGet(key, { contentType: "video/mp4" }), 302);
});
