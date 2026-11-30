import { changeVoice, publishTake, stageTake } from "@/lib/server/voice";
import { levels } from "@/lib/server/media";
import { CLIPS_DIR, VOICE_META, readJSON, safeId, writeJSON, type VoiceMeta } from "@/lib/server/paths";


export const runtime = "nodejs";

const EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav" };

/** POST /api/voice/clips — multipart {promptId, file}. Stores a push-to-talk take after server QC (silence/level). */
export async function POST(req: Request) {
  const fd = await req.formData();
  const id = safeId(fd.get("promptId"));
  const file = fd.get("file");
  if (!id || !(file instanceof File)) return Response.json({ ok: false, reason: "Missing recording." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return Response.json({ ok: false, reason: "That take is too long. Just read the one sentence." }, { status: 413 });

  const ext = EXT[file.type.split(";")[0]] ?? "webm";
  return changeVoice(() => stageTake(file, ext, async (staged) => {
    const lv = await levels(staged);
    const reject = (reason: string) => Response.json({ ok: false, reason });
    if (!lv) return reject("We couldn't read that recording. Try again?");
    if (lv.duration < 1) return reject("That was a bit short. Try reading the whole sentence.");
    if (!(lv.max > -30) || !(lv.mean > -55)) return reject("We could barely hear you. Move a little closer.");
    if (lv.max > -0.2 && lv.mean > -12) return reject("That clipped a little. Try a touch softer?");

    await publishTake(staged, CLIPS_DIR, id, ext);
    if (id === "consent") {
      const meta = (await readJSON<VoiceMeta>(VOICE_META)) ?? {};
      await writeJSON(VOICE_META, { ...meta, consent: { kind: "spoken", at: Date.now() } });
    }
    return Response.json({ ok: true });
  }));
}
