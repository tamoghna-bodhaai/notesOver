import { existsSync } from "node:fs";
import { rendererAvailable } from "@/lib/server/renderer";
import { hasKey, MODELS } from "@/lib/server/openrouter";
import { hasTools } from "@/lib/server/media";
import { REFERENCE } from "@/lib/server/paths";
import { TTS_MODEL } from "@/lib/server/tts";

export const dynamic = "force-dynamic";

/** Capabilities the client uses to choose real rendering vs. the offline preview. */
export async function GET() {
  const t = hasTools();
  const worker = await rendererAvailable();
  return Response.json({ openrouter: hasKey(), ffmpeg: t.ffmpeg, worker, voice: existsSync(REFERENCE), models: { ...MODELS, tts: TTS_MODEL } });
}
