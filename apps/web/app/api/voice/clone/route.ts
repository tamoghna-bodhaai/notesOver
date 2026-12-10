import path from "node:path";
import { eq } from "drizzle-orm";
import { withCloneAccess } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";
import { buildReference } from "@/lib/server/media";
import { errorResponse, hasKey } from "@/lib/server/openrouter";
import { rateLimit } from "@/lib/server/queue";
import * as storage from "@/lib/server/storage";
import { speakWithReference } from "@/lib/server/tts";
import { changeVoice, getProfile, saveProfile, tempDir } from "@/lib/server/voice";

export const runtime = "nodejs";
export const maxDuration = 180;

const PREVIEW_TEXT = "Let's see why this actually works. Notice how the area grows... as we stretch the rectangle.";

/** POST /api/voice/clone — {source:"clips"|"upload"}. Builds reference.mp3 and (with a key) a cloned preview sample. */
export const POST = withCloneAccess(async (req, user) => {
  if (!(await rateLimit(user.id, "clone", 10, 3600))) return Response.json({ error: "Too many voice builds this hour. Try again later." }, { status: 429 });
  return changeVoice(user.id, () => build(req, user.id));
});

async function build(req: Request, userId: string) {
  try {
    const { source } = await req.json();
    const vp = await getProfile(userId);
    if (!vp?.consentKind) return Response.json({ error: "Consent is missing. Start the voice setup again." }, { status: 400 });

    let inputKeys: string[];
    if (source === "upload") {
      if (!vp.uploadKey || !(await storage.exists(vp.uploadKey))) return Response.json({ error: "Upload a recording first." }, { status: 400 });
      inputKeys = [vp.uploadKey];
    } else {
      const clips = (await db().select().from(schema.voiceClips).where(eq(schema.voiceClips.userId, userId)))
        .filter((c) => c.promptId !== "consent").sort((a, b) => a.promptId.localeCompare(b.promptId, undefined, { numeric: true }));
      if (clips.length < 5) return Response.json({ error: "We need at least 5 recorded sentences." }, { status: 400 });
      inputKeys = clips.map((c) => c.storageKey);
    }

    return await tempDir(async (dir) => {
      const inputs: string[] = [];
      for (const [i, k] of inputKeys.entries()) {
        const f = path.join(dir, `in${i}${path.extname(k)}`);
        if (!(await storage.download(k, f))) throw new Error("A recording is missing. Record it again.");
        inputs.push(f);
      }
      const ref = path.join(dir, "reference.mp3");
      await buildReference(inputs, ref, 20);
      await storage.putFile(storage.keys.reference(userId), ref, "audio/mpeg");
      await storage.remove(storage.keys.preview(userId));

      let preview = false, previewError: string | undefined;
      if (hasKey()) {
        try { await storage.put(storage.keys.preview(userId), await speakWithReference(PREVIEW_TEXT, ref), "audio/mpeg"); preview = true; }
        catch (e) { previewError = e instanceof Error ? e.message : String(e); console.error("[voice] preview failed:", previewError); }
      }
      await saveProfile(userId, {
        source: source === "upload" ? "upload" : "clips", builtAt: new Date(),
        referenceKey: storage.keys.reference(userId), previewKey: preview ? storage.keys.preview(userId) : null,
      });
      return Response.json({ ok: true, preview, previewError });
    });
  } catch (e) {
    return errorResponse(e);
  }
}
