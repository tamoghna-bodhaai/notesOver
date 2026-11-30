import path from "node:path";
import { runDir } from "@/lib/server/jobs";
import { serveFile } from "@/lib/server/media";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";

/** GET /api/videos/:id/file — final MP4 with Range support; ?download=name forces a save. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = safeId((await params).id);
  if (!id) return new Response("Not found", { status: 404 });
  const dl = new URL(req.url).searchParams.get("download");
  return serveFile(req, path.join(runDir(id), "final.mp4"), "video/mp4", dl ? `${dl}.mp4` : undefined);
}
