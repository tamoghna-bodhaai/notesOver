import { PRESETS } from "@/lib/presets";
import { PRESET_TTS_MODEL } from "@/lib/server/tts";

/** GET /api/voice/presets — the preset narrators and the model that voices them. */
export function GET() {
  return Response.json({ model: PRESET_TTS_MODEL, presets: PRESETS.map(({ instructions, ...p }) => p) });
}
