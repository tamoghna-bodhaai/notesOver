/** Live voice tutor: builds the grounded system prompt and mints single-use Gemini Live tokens. Server-only. */
import path from "node:path";
import { appendFile } from "node:fs/promises";
import { GoogleGenAI, Modality } from "@google/genai";
import { readJSON } from "./paths";
import { runDir } from "./jobs";
import { presetById } from "../presets";

export const LIVE_MODEL = process.env.LIVE_MODEL || "gemini-3.8-live";
export const MAX_SESSION_SECONDS = 10 * 60;
// USD per 1M tokens (audio in / audio out). Override when Google's pricing changes.
const RATE_IN = Number(process.env.LIVE_RATE_IN ?? 3);
const RATE_OUT = Number(process.env.LIVE_RATE_OUT ?? 12);

type Script = { title: string; scenes: { idx: number; title: string; narration: string }[] };
type Problem = { text: string; answer?: string };
type Req = { narrator?: string };

export function hasGeminiKey() { return Boolean(process.env.GEMINI_API_KEY); }

export async function buildInstruction(id: string, sceneIdx: number, t: number) {
  const dir = runDir(id);
  const [script, problem, req] = await Promise.all([
    readJSON<Script>(path.join(dir, "script.json")),
    readJSON<Problem>(path.join(dir, "problem.json")),
    readJSON<Req>(path.join(dir, "request.json")),
  ]);
  if (!script) throw new Error("This video has no script yet.");
  const preset = presetById(req?.narrator);
  const scene = script.scenes[sceneIdx] ?? script.scenes[0];
  const lang = preset?.language === "hindi" ? "Hindi" : preset?.language === "en-IN" ? "Indian English" : "natural Hinglish";
  const transcript = script.scenes.map((s) => `[Scene ${s.idx + 1}: ${s.title}]\n${s.narration}`).join("\n\n");
  const text = `You are ${preset?.label ?? "the tutor"}, the friendly tutor who narrated the explainer video "${script.title}". The learner paused the video to ask you questions out loud.

How to talk:
- This is a spoken conversation. Keep each answer short (2-5 sentences), then check understanding or invite a follow-up.
- Default to ${lang}, but mirror whatever language the learner uses (English, Hindi, or Hinglish).
- Say math aloud the way a teacher would ("tan inverse of x", "n squared"), never read out LaTeX symbols.
- Ground answers in the video and problem below. If asked something unrelated, gently steer back to this topic.
- If you're not sure, say so rather than guessing.

The learner paused at ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}, in scene ${scene.idx + 1} "${scene.title}". Assume questions like "this" or "here" refer to that scene.

Problem the video solves:
${problem?.text ?? "(unavailable)"}${problem?.answer ? `\nFinal answer: ${problem.answer}` : ""}

Full narration of the video:
${transcript}`;
  return { text, voice: preset?.voice ?? "Kore" };
}

export async function mintToken(instruction: string, voice: string) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!, httpOptions: { apiVersion: "v1alpha" } });
  const now = Date.now();
  const token = await ai.authTokens.create({
    config: {
      uses: 1,
      newSessionExpireTime: new Date(now + 60_000).toISOString(),
      expireTime: new Date(now + (MAX_SESSION_SECONDS + 60) * 1000).toISOString(),
      liveConnectConstraints: {
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: instruction,
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      },
      lockAdditionalFields: [],
    },
  });
  if (!token.name) throw new Error("Gemini did not return a session token.");
  return token.name;
}

export async function logUsage(id: string, tokensIn: number, tokensOut: number) {
  const cost = (tokensIn * RATE_IN + tokensOut * RATE_OUT) / 1e6;
  await appendFile(path.join(runDir(id), "costs.jsonl"), JSON.stringify({ at: Date.now() / 1000, stage: "tutor", kind: "llm", model: LIVE_MODEL, cost, tokens_in: tokensIn, tokens_out: tokensOut }) + "\n");
}
