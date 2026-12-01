import { presetById } from "@/lib/presets";
import { withUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/openrouter";
import * as storage from "@/lib/server/storage";
import { PRESET_TTS_MODEL, speakWithPreset } from "@/lib/server/tts";

export const runtime = "nodejs";
export const maxDuration = 120;

const inflight = new Map<string, Promise<void>>();

/** GET /api/voice/presets/:id — sample clip, generated once per preset+model and cached in shared storage. */
export const GET = withUser<{ params: Promise<{ id: string }> }>(async (req, _user, { params }) => {
  const preset = presetById((await params).id);
  if (!preset) return Response.json({ error: "Unknown preset" }, { status: 404 });
  const key = storage.keys.preset(`${preset.id}.${PRESET_TTS_MODEL.replace(/\W+/g, "_")}.mp3`);
  try {
    if (!(await storage.exists(key))) {
      let job = inflight.get(key);
      if (!job) {
        job = (async () => { await storage.put(key, await speakWithPreset(preset.sample, preset.voice, preset.instructions), "audio/mpeg"); })()
          .finally(() => inflight.delete(key));
        inflight.set(key, job);
      }
      await job;
    }
    return storage.serve(req, key, "audio/mpeg");
  } catch (e) {
    return errorResponse(e);
  }
});
