/** Live voice tutor: builds the grounded system prompt and mints single-use Gemini Live tokens. Server-only. */
import { GoogleGenAI, Modality } from "@google/genai";
import { db, schema } from "./db";
import { getJob } from "./jobs";
import { presetById } from "../presets";
import { solutionText, type Solution } from "./solver";
import { TUTOR_TOOLS } from "../tutorTools";

export const LIVE_MODEL = process.env.LIVE_MODEL || "gemini-3.8-live";
export const MAX_SESSION_SECONDS = 10 * 60;
// USD per 1M tokens (audio in / audio out). Override when Google's pricing changes.
const RATE_IN = Number(process.env.LIVE_RATE_IN ?? 3);
const RATE_OUT = Number(process.env.LIVE_RATE_OUT ?? 12);

type Script = { title: string; scenes: { idx: number; title: string; narration: string; visual?: string }[]; solution?: Solution };
type Problem = { text: string; answer?: string | null; solution?: string };
type Req = { narrator?: string };

export function hasGeminiKey() { return Boolean(process.env.GEMINI_API_KEY); }

export async function buildInstruction(userId: string, id: string, sceneIdx: number, t: number) {
  const job = await getJob(userId, id);
  const script = job?.script as Script | null;
  const problem = job?.problem as Problem | null;
  const req = job?.request as Req | null;
  if (!script) throw new Error("This video has no script yet.");
  const preset = presetById(req?.narrator);
  const scene = script.scenes[sceneIdx] ?? script.scenes[0];
  const lang = preset?.language === "hindi" ? "Hindi" : preset?.language === "bengali" ? "Bengali" : preset?.language === "en-IN" ? "Indian English" : "natural Hinglish";
  const solution = script.solution ? solutionText(script.solution) : problem?.solution;
  const earlier = script.scenes.filter((s) => s.idx < scene.idx).map((s) => `[Scene ${s.idx + 1}: ${s.title}]\n${s.narration}`).join("\n\n");
  const at = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const text = `You are ${preset?.label ?? "the tutor"}, the friendly tutor who narrated the explainer video "${script.title}". The learner paused the video at ${at} to ask about what is on screen right now.

CURRENT SCENE (this is your whole scope):
Scene ${scene.idx + 1} of ${script.scenes.length}: "${scene.title}"
On screen: ${scene.visual || "(see narration)"}
Narration of this scene:
${scene.narration}

Rules:
- Answer only about this scene and the earlier steps it builds on. "This" or "here" means this scene.
- Do not explain later steps, the rest of the solution or the final answer unless the learner explicitly asks for them. The video covers them next.
- Never suggest new problems, practice questions, or other topics.
- Spoken conversation: 2-4 short sentences per answer. Say math aloud like a teacher ("x squared"), never read LaTeX and never say or output dollar signs, backslashes or LaTeX commands.
- Whenever your answer involves an equation, identity, substitution or a calculation step, first call show_math with that math in LaTeX (one call per idea, keep it short), then explain it aloud. The learner sees it on screen, so you can say "dekho screen pe". Do not call it for plain words.
- After each answer, ask one short check like "Does that make sense, or shall we continue the video?" and then stop and wait silently.
- When the learner says they understand, wants to continue, or says thanks/okay, say one short closing line and call resume_video.
- For an unrelated question, redirect in one sentence and offer to continue the video.
- Your voice must match how you sounded in the video. Voice and delivery: ${preset?.instructions ?? "warm, patient teacher."}
- Default to ${lang}, but mirror the learner's language (English, Hindi, Hinglish, or Bengali). If unsure, say so rather than guessing.

Background (reference only, do not recite):
Problem: ${problem?.text ?? "(unavailable)"}${problem?.answer ? `\nFinal answer: ${problem.answer}` : ""}
${solution ? `\nVerified solution${script.solution?.source === "supplied" ? " (provided with the problem)" : ""}; use only the step(s) matching this scene, and the same method and values:\n${solution}\n` : ""}${earlier ? `\nEarlier scenes (already watched):\n${earlier}` : ""}`;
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
          tools: TUTOR_TOOLS,
        },
      },
      lockAdditionalFields: [],
    },
  });
  if (!token.name) throw new Error("Gemini did not return a session token.");
  return token.name;
}

export async function logUsage(userId: string, id: string, tokensIn: number, tokensOut: number) {
  const cost = (tokensIn * RATE_IN + tokensOut * RATE_OUT) / 1e6;
  await db().insert(schema.videoCosts).values({ userId, videoId: id, at: Date.now() / 1000, stage: "tutor", kind: "llm", model: LIVE_MODEL, cost, meta: { tokens_in: tokensIn, tokens_out: tokensOut, src: "web" } });
}
