import { changeVoice } from "@/lib/server/voice";
import { existsSync } from "node:fs";
import { readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildReference } from "@/lib/server/media";
import { errorResponse, hasKey } from "@/lib/server/openrouter";
import { CLIPS_DIR, PREVIEW, REFERENCE, VOICE_DIR, VOICE_META, readJSON, writeJSON, type VoiceMeta } from "@/lib/server/paths";
import { speakWithReference } from "@/lib/server/tts";


export const runtime = "nodejs";
export const maxDuration = 180;

const PREVIEW_TEXT = "Let's see why this actually works. Notice how the area grows... as we stretch the rectangle.";

/** POST /api/voice/clone — {source:"clips"|"upload"}. Builds reference.mp3 and (with a key) a cloned preview sample. */
export async function POST(req: Request) {
  return changeVoice(() => build(req));
}

async function build(req: Request) {
  try {
    const { source } = await req.json();
    const meta = (await readJSON<VoiceMeta>(VOICE_META)) ?? {};
    if (!meta.consent) return Response.json({ error: "Consent is missing. Start the voice setup again." }, { status: 400 });

    let inputs: string[];
    if (source === "upload") {
      if (!meta.uploadFile || !existsSync(path.join(VOICE_DIR, meta.uploadFile))) return Response.json({ error: "Upload a recording first." }, { status: 400 });
      inputs = [path.join(VOICE_DIR, meta.uploadFile)];
    } else {
      const files = existsSync(CLIPS_DIR) ? (await readdir(CLIPS_DIR)).filter((f) => !f.startsWith("consent.")).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : [];
      if (files.length < 5) return Response.json({ error: "We need at least 5 recorded sentences." }, { status: 400 });
      inputs = files.map((f) => path.join(CLIPS_DIR, f));
    }

    const staged = path.join(VOICE_DIR, "reference.next.mp3");
    try {
      await buildReference(inputs, staged, 20);
      await rename(staged, REFERENCE);
    } finally { await rm(staged, { force: true }); }
    await rm(PREVIEW, { force: true });

    let preview = false, previewError: string | undefined;
    if (hasKey()) {
      try { await writeFile(PREVIEW, await speakWithReference(PREVIEW_TEXT, REFERENCE)); preview = true; }
      catch (e) { previewError = e instanceof Error ? e.message : String(e); console.error("[voice] preview failed:", previewError); }
    }
    await writeJSON(VOICE_META, { ...meta, source: source === "upload" ? "upload" : "clips", builtAt: Date.now() });
    return Response.json({ ok: true, preview, previewError });
  } catch (e) {
    return errorResponse(e);
  }
}
