/** Voice-cloned speech via OpenRouter /audio/speech (seed-audio clones from input_references). */
import { readFile } from "node:fs/promises";
import { openRouterPost } from "./openrouter";

export const TTS_MODEL = process.env.TTS_MODEL || "bytedance-seed/seed-audio-1-0";

export async function speakWithReference(text: string, referenceMp3: string): Promise<Buffer> {
  const data = (await readFile(referenceMp3)).toString("base64");
  const res = await openRouterPost("/audio/speech",
    { model: TTS_MODEL, input: text, response_format: "mp3", input_references: [{ type: "input_audio", input_audio: { data, format: "mp3" } }] },
    { timeoutMs: 120_000 });
  return Buffer.from(await res.arrayBuffer());
}

export const PRESET_TTS_MODEL = process.env.PRESET_TTS_MODEL || "google/gemini-3.8-flash-tts";

/** Preset voice (Gemini TTS). Gemini only returns wav/pcm here, so we transcode to mp3. */
export async function speakWithPreset(text: string, voice: string, instructions: string): Promise<Buffer> {
  const res = await openRouterPost("/audio/speech",
    { model: PRESET_TTS_MODEL, input: text, voice, instructions, response_format: "wav" },
    { timeoutMs: 120_000 });
  const wav = Buffer.from(await res.arrayBuffer());
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { ffmpeg } = await import("./media");
  const dir = await mkdtemp(path.join(tmpdir(), "xplain-tts-"));
  try {
    await writeFile(path.join(dir, "in.wav"), wav);
    await ffmpeg(["-i", path.join(dir, "in.wav"), "-c:a", "libmp3lame", "-b:a", "128k", path.join(dir, "out.mp3")]);
    return await readFile(path.join(dir, "out.mp3"));
  } finally { await rm(dir, { recursive: true, force: true }); }
}
