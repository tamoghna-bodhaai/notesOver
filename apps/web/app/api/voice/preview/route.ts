import { withCloneAccess } from "@/lib/server/auth";
import * as storage from "@/lib/server/storage";
import { getProfile } from "@/lib/server/voice";

export const runtime = "nodejs";

/** GET /api/voice/preview — the cloned sample; ?ref=1 plays the reference clip instead. */
export const GET = withCloneAccess(async (req, user) => {
  const vp = await getProfile(user.id);
  const key = new URL(req.url).searchParams.get("ref") ? vp?.referenceKey : vp?.previewKey;
  if (!key) return new Response("Not found", { status: 404 });
  return storage.serve(req, key, "audio/mpeg");
});
