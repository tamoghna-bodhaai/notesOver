import { sharedItemVideoFile } from "@/lib/server/lessons";
import * as storage from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/share/:token/items/:itemId — public MP4 for a shared lesson (no sign-in). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string; itemId: string }> }) {
  const { token, itemId } = await params;
  const file = await sharedItemVideoFile(token, itemId).catch(() => null);
  if (!file) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  // Check exercise publication on each playback request, including subsequent range requests.
  if (file.exercise || process.env.VIDEO_PROXY === "1") return storage.serve(req, file.finalKey, "video/mp4");
  return new Response(null, { status: 302, headers: {
    Location: await storage.presignGet(file.finalKey, { contentType: "video/mp4" }),
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
