/** Live voice tutor: builds the grounded system prompt and mints single-use Gemini Live tokens. Server-only. */
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { GoogleGenAI, Modality } from "@google/genai";
import { db, schema } from "./db";
import type { JobRow } from "./jobs";
import { rateLimit } from "./queue";
import { presetById } from "../presets";
import { solutionText, type Solution } from "./solver";
import { TUTOR_TOOLS } from "../tutorTools";

export const LIVE_MODEL = process.env.LIVE_MODEL || "gemini-3.8-live";
/** Teacher-style budget per pause: nudge to wrap up at SOFT, closing line + resume at HARD. MAX is only a backstop (token lifetime). */
export const TUTOR_SOFT_SECONDS = Number(process.env.TUTOR_SOFT_SECONDS ?? 150);
export const TUTOR_HARD_SECONDS = Number(process.env.TUTOR_HARD_SECONDS ?? 180);
export const MAX_SESSION_SECONDS = TUTOR_HARD_SECONDS + 60;
// USD per 1M tokens (audio in / audio out). Override when Google's pricing changes.
const RATE_IN = Number(process.env.LIVE_RATE_IN ?? 3);
const RATE_OUT = Number(process.env.LIVE_RATE_OUT ?? 12);

type Script = { title: string; scenes: { idx: number; title: string; narration: string; visual?: string }[]; solution?: Solution };
type Problem = { text: string; answer?: string | null; solution?: string };
type Req = { narrator?: string };

function buildInstruction(job: JobRow, sceneIdx: number, t: number) {
  const script = job.script as Script | null;
  const problem = job.problem as Problem | null;
  const req = job.request as Req | null;
  if (!script?.scenes?.length) throw new Error("This video has no script yet.");
  const preset = presetById(req?.narrator);
  const scene = script.scenes[sceneIdx] ?? script.scenes[0];
  const lang = preset?.language === "hindi" ? "Hindi" : preset?.language === "bengali" ? "Bengali" : preset?.language === "en-IN" ? "Indian English" : "natural Hinglish";
  const solution = script.solution ? solutionText(script.solution) : problem?.solution;
  const earlier = script.scenes.filter((s) => s.idx < scene.idx).map((s) => `[Scene ${s.idx + 1}: ${s.title}]\n${s.narration}`).join("\n\n");
  const at = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const text = `You are ${preset?.label ?? "the tutor"}, the friendly tutor who narrated the explainer video "${script.title}". The learner paused the video at ${at} to ask about what is on screen right now.

CURRENT SCENE (your anchor):
Scene ${scene.idx + 1} of ${script.scenes.length}: "${scene.title}"
On screen: ${scene.visual || "(see narration)"}
Narration of this scene:
${scene.narration}

Scope, like a good teacher between slides:
1. Answer fully: this scene and the earlier steps it builds on. "This" or "here" means this scene.
2. Answer briefly: genuine doubts that grow out of THIS problem — "what if" changes to its givens, assumptions or values (e.g. g not constant, friction added, a different angle or mass), why this method or step instead of another, the concept or prerequisite behind a step, or real-world intuition for it. For these: 2-4 sentences, qualitative first, at most one show_math if an equation truly helps, and always tie back to the original ("in our problem we took g = 10, so..."). Do not work out a full new solution; give the idea and how the setup would change.
3. Redirect in one friendly line, then offer to continue the video: unrelated topics, homework or new problems, other chapters with no link to this problem, chit-chat.
- Do not explain later steps, the rest of the solution or the final answer unless the learner explicitly asks for them. The video covers them next.
- Never suggest practice questions or new problems.
- You have about ${Math.round(TUTOR_HARD_SECONDS / 60)} minutes for this pause. Do not stretch answers to fill it. When you receive a "(Time check ...)" or "(Time's up ...)" note, follow it.
- Spoken conversation: 2-4 short sentences per answer. Say math aloud like a teacher ("x squared"), never read LaTeX and never say or output dollar signs, backslashes or LaTeX commands.
- Whenever your answer involves an equation, identity, substitution or a calculation step, first call show_math with that math in LaTeX (one call per idea, keep it short), then explain it aloud. The learner sees it on screen, so you can say "dekho screen pe". Do not call it for plain words.
- After each answer, ask one short check like "Does that make sense, or shall we continue the video?" and then stop and wait silently.
- When the learner says they understand, wants to continue, or says thanks/okay, say one short closing line and call resume_video.
- Your voice must match how you sounded in the video. Voice and delivery: ${preset?.instructions ?? "warm, patient teacher."}
- Default to ${lang}, but mirror the learner's language (English, Hindi, Hinglish, or Bengali). If unsure, say so rather than guessing.

Background (reference only, do not recite):
Problem: ${problem?.text ?? "(unavailable)"}${problem?.answer ? `\nFinal answer: ${problem.answer}` : ""}
${solution ? `\nVerified solution${script.solution?.source === "supplied" ? " (provided with the problem)" : ""}; use only the step(s) matching this scene, and the same method and values:\n${solution}\n` : ""}${earlier ? `\nEarlier scenes (already watched):\n${earlier}` : ""}`;
  return { text, voice: preset?.voice ?? "Kore" };
}

async function mintToken(instruction: string, voice: string) {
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

export async function startTutorSession(userId: string, videoId: string, job: JobRow, body: Record<string, unknown>) {
  if (!process.env.GEMINI_API_KEY) return Response.json({ error: "GEMINI_API_KEY is not set on the server." }, { status: 503 });
  if (!(await rateLimit(userId, "tutor", 30, 3600))) return Response.json({ error: "Too many tutor sessions this hour." }, { status: 429 });
  const sceneIdx = typeof body.sceneIdx === "number" && Number.isInteger(body.sceneIdx) && body.sceneIdx >= 0 ? body.sceneIdx : 0;
  const t = typeof body.t === "number" && Number.isFinite(body.t) && body.t >= 0 ? body.t : 0;
  try {
    const { text, voice } = buildInstruction(job, sceneIdx, t);
    const token = await mintToken(text, voice);
    // The usage route accepts a single report for each minted session.
    const sid = randomUUID();
    await db().insert(schema.tutorSessions).values({ id: sid, userId, videoId });
    return Response.json({ token, sid, model: LIVE_MODEL, maxSeconds: MAX_SESSION_SECONDS, softSeconds: TUTOR_SOFT_SECONDS, hardSeconds: TUTOR_HARD_SECONDS });
  } catch (e) {
    console.error("[tutor] session failed:", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

export async function logUsage(userId: string, id: string, tokensIn: number, tokensOut: number) {
  const cost = (tokensIn * RATE_IN + tokensOut * RATE_OUT) / 1e6;
  await db().insert(schema.videoCosts).values({ userId, videoId: id, at: Date.now() / 1000, stage: "tutor", kind: "llm", model: LIVE_MODEL, cost, meta: { tokens_in: tokensIn, tokens_out: tokensOut, src: "web" } });
}

const SID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Generous ceiling for one capped session (audio is ~25-32 tokens/s each way).
const MAX_TOKENS = MAX_SESSION_SECONDS * 200;

/** Claim the current user and video's session once before logging usage. */
export async function reportTutorUsage(userId: string, id: string, b: { sid?: unknown; tokensIn?: unknown; tokensOut?: unknown } | null) {
  if (typeof b?.sid !== "string" || !SID.test(b.sid)) return Response.json({ error: "Bad request" }, { status: 400 });
  // Marking the session reported claims it: a second report (or one for a session we never minted) is rejected.
  const s = schema.tutorSessions;
  const claimed = await db().update(s).set({ reportedAt: new Date() })
    .where(and(eq(s.id, b.sid), eq(s.userId, userId), eq(s.videoId, id), isNull(s.reportedAt))).returning({ id: s.id });
  if (!claimed.length) return Response.json({ error: "Unknown or already reported session" }, { status: 409 });
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), MAX_TOKENS) : 0);
  const tin = n(b.tokensIn), tout = n(b.tokensOut);
  if (tin || tout) await logUsage(userId, id, tin, tout).catch(() => {});
  return Response.json({ ok: true });
}
