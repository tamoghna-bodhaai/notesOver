import { changeVoice, purgeVoice } from "@/lib/server/voice";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { CLIPS_DIR, PREVIEW, REFERENCE, VOICE_META, readJSON, type VoiceMeta } from "@/lib/server/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


/** GET /api/voice: what's stored server-side. */
export async function GET() {
  const meta = (await readJSON<VoiceMeta>(VOICE_META)) ?? {};
  const clips = existsSync(CLIPS_DIR) ? (await readdir(CLIPS_DIR)).map((f) => f.replace(/\.\w+$/, "")).filter((f) => f !== "consent") : [];
  return Response.json({ ...meta, clips, reference: existsSync(REFERENCE), preview: existsSync(PREVIEW) });
}

/** DELETE /api/voice: removes recordings, uploads, the reference clip and preview. */
export async function DELETE() {
  return changeVoice(async () => {
    await purgeVoice();
    return Response.json({ ok: true });
  });
}
