import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { presetById } from "@/lib/presets";
import { serveFile } from "@/lib/server/media";
import { errorResponse } from "@/lib/server/openrouter";
import { DATA } from "@/lib/server/paths";
import { PRESET_TTS_MODEL, speakWithPreset } from "@/lib/server/tts";

export const runtime = "nodejs";
export const maxDuration = 120;

const inflight = new Map<string, Promise<void>>();

/** GET /api/voice/presets/:id — sample clip, generated once per preset+model and cached on disk. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const preset = presetById((await params).id);
  if (!preset) return Response.json({ error: "Unknown preset" }, { status: 404 });
  const file = path.join(DATA, "presets", `${preset.id}.${PRESET_TTS_MODEL.replace(/\W+/g, "_")}.mp3`);
  try {
    if (!existsSync(file)) {
      let job = inflight.get(file);
      if (!job) {
        job = (async () => {
          await mkdir(path.dirname(file), { recursive: true });
          await writeFile(file, await speakWithPreset(preset.sample, preset.voice, preset.instructions));
        })().finally(() => inflight.delete(file));
        inflight.set(file, job);
      }
      await job;
    }
    return serveFile(req, file, "audio/mpeg");
  } catch (e) {
    return errorResponse(e);
  }
}
