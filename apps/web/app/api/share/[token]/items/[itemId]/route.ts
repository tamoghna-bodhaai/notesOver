import { itemVideoKey } from "@/lib/server/lessons";
import * as storage from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/share/:token/items/:itemId — public MP4 for a shared lesson (no sign-in). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string; itemId: string }> }) {
  const { token, itemId } = await params;
  const key = /^[A-Za-z0-9_-]{20,40}$/.test(token) ? await itemVideoKey({ token }, itemId).catch(() => null) : null;
  if (!key) return new Response("Not found", { status: 404 });
  if (process.env.VIDEO_PROXY === "1") return storage.serve(req, key, "video/mp4");
  return Response.redirect(await storage.presignGet(key, { contentType: "video/mp4" }), 302);
}
