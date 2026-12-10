import { withCloneAccess } from "@/lib/server/auth";
import { levels } from "@/lib/server/media";
import * as storage from "@/lib/server/storage";
import { changeVoice, getProfile, saveProfile, stageTake } from "@/lib/server/voice";

export const runtime = "nodejs";

const MAX = 20 * 1024 * 1024;
const OK_EXT = /\.(mp3|m4a|wav|ogg|webm|aac|flac)$/i;

/** POST /api/voice/upload — multipart {file, attest="yes"}. Stores an uploaded recording of the user's own voice. */
export const POST = withCloneAccess(async (req, user) => {
  const fd = await req.formData();
  const file = fd.get("file");
  if (fd.get("attest") !== "yes") return Response.json({ error: "Please confirm this is your own voice." }, { status: 400 });
  if (!(file instanceof File)) return Response.json({ error: "Choose an audio file." }, { status: 400 });
  if (!OK_EXT.test(file.name) && !file.type.startsWith("audio/")) return Response.json({ error: "That doesn't look like an audio file. MP3 works best." }, { status: 415 });
  if (file.size > MAX) return Response.json({ error: "That file is over 20 MB. A 15–60 second clip is plenty." }, { status: 413 });

  const ext = (file.name.match(OK_EXT)?.[1] ?? "mp3").toLowerCase();
  return changeVoice(user.id, () => stageTake(file, ext, async (staged) => {
    const lv = await levels(staged);
    const reject = (error: string) => Response.json({ error }, { status: 422 });
    if (!lv) return reject("We couldn't decode that file. Try exporting it as MP3.");
    if (lv.duration < 8) return reject(`That clip is only ${lv.duration.toFixed(1)} s. We need at least 8 seconds of you speaking.`);
    if (!(lv.mean > -50)) return reject("That recording is almost silent. Pick one where you're speaking clearly.");

    const old = (await getProfile(user.id))?.uploadKey;
    const key = storage.keys.voiceUpload(user.id, ext);
    await storage.putFile(key, staged, file.type || "audio/mpeg");
    if (old && old !== key) await storage.remove(old);
    await saveProfile(user.id, { uploadKey: key, consentKind: "attested", consentAt: new Date() });
    return Response.json({ ok: true, duration: Math.round(lv.duration) });
  }));
});
