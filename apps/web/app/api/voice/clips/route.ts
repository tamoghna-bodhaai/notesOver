import { withCloneAccess } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";
import { levels } from "@/lib/server/media";
import { safeId } from "@/lib/server/paths";
import * as storage from "@/lib/server/storage";
import { changeVoice, saveProfile, stageTake } from "@/lib/server/voice";

export const runtime = "nodejs";

const EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav" };

/** POST /api/voice/clips — multipart {promptId, file}. Stores a push-to-talk take after server QC (silence/level). */
export const POST = withCloneAccess(async (req, user) => {
  const fd = await req.formData();
  const id = safeId(fd.get("promptId"));
  const file = fd.get("file");
  if (!id || !(file instanceof File)) return Response.json({ ok: false, reason: "Missing recording." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return Response.json({ ok: false, reason: "That take is too long. Just read the one sentence." }, { status: 413 });

  const type = file.type.split(";")[0];
  const ext = EXT[type] ?? "webm";
  return changeVoice(user.id, () => stageTake(file, ext, async (staged) => {
    const lv = await levels(staged);
    const reject = (reason: string) => Response.json({ ok: false, reason });
    if (!lv) return reject("We couldn't read that recording. Try again?");
    if (lv.duration < 1) return reject("That was a bit short. Try reading the whole sentence.");
    if (!(lv.max > -30) || !(lv.mean > -55)) return reject("We could barely hear you. Move a little closer.");
    if (lv.max > -0.2 && lv.mean > -12) return reject("That clipped a little. Try a touch softer?");

    const key = storage.keys.clip(user.id, id, ext);
    await storage.putFile(key, staged, type || "audio/webm");
    const row = { userId: user.id, promptId: id, storageKey: key, durationMs: Math.round(lv.duration * 1000) };
    await db().insert(schema.voiceClips).values(row)
      .onConflictDoUpdate({ target: [schema.voiceClips.userId, schema.voiceClips.promptId], set: row });
    if (id === "consent") await saveProfile(user.id, { consentKind: "spoken", consentAt: new Date() });
    return Response.json({ ok: true });
  }));
});
