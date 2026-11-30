import { PREVIEW, REFERENCE } from "@/lib/server/paths";
import { serveFile } from "@/lib/server/media";

export const runtime = "nodejs";

/** GET /api/voice/preview — the cloned sample; ?ref=1 plays the reference clip instead. */
export function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get("ref");
  return serveFile(req, ref ? REFERENCE : PREVIEW, "audio/mpeg");
}
