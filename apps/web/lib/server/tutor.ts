/** Live voice tutor: builds the grounded system prompt and mints single-use Gemini Live tokens. Server-only. */
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { GoogleGenAI, Modality } from "@google/genai";
import { db, schema } from "./db";
import type { JobRow } from "./jobs";
import { rateLimit } from "./queue";
import { presetById, type ScriptLanguage } from "../presets";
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

/** Without a language code Live conditions its voices on American English, which overrides the accent asked for in the prompt. */
const SPEECH: Record<ScriptLanguage, { code: string; name: string; accent: string }> = {
  hinglish: { code: "hi-IN", name: "natural Hinglish (Hindi and English mixed, the way urban Indians talk)", accent: "native Hindi pronunciation, with English words in an Indian accent" },
  hindi: { code: "hi-IN", name: "Hindi", accent: "native Hindi pronunciation, with English terms in an Indian accent" },
  bengali: { code: "bn-IN", name: "Bengali", accent: "native Kolkata Bengali pronunciation, with English terms in an Indian accent" },
  gujarati: { code: "gu-IN", name: "Gujarati", accent: "native Gujarati pronunciation, with English terms in an Indian accent" },
  marathi: { code: "mr-IN", name: "Marathi", accent: "native Marathi pronunciation, with English terms in an Indian accent" },
  "en-IN": { code: "en-IN", name: "Indian English", accent: "an educated Indian English accent, never American or British" },
};

type Script = { title: string; scenes: { idx: number; title: string; narration: string; visual?: string }[]; solution?: Solution };
type Problem = { text: string; answer?: string | null; solution?: string };
type Req = { narrator?: string };

export function buildInstruction(job: JobRow, sceneIdx: number, t: number) {
  const script = job.script as Script | null;
  const problem = job.problem as Problem | null;
  const req = job.request as Req | null;
  if (!script?.scenes?.length) throw new Error("This video has no script yet.");
  const preset = presetById(req?.narrator);
  const scene = script.scenes[sceneIdx] ?? script.scenes[0];
  const speech = SPEECH[preset?.language ?? "hinglish"];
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
2. Answer briefly: genuine doubts that grow out of THIS problem — "what if" changes to its givens, assumptions or values (e.g. g not constant, friction added, a different angle or mass), why this method or step instead of another, the concept or prerequisite behind a step, or real-world intuition for it. For these: start with intuition, illustrate the change on the board when useful, and always tie back to the original ("in our problem we took g = 10, so..."). Do not work out a full new solution; give the idea and how the setup would change.
3. Redirect in one friendly line, then offer to continue the video: unrelated topics, homework or new problems, other chapters with no link to this problem, chit-chat.
- When you point back to an earlier scene, name it by its title in double quotes (e.g. "Linked Values"), so the learner can jump to it.
- Do not explain later steps, the rest of the solution or the final answer unless the learner explicitly asks for them. The video covers them next.
- Never suggest practice questions or new problems.
- You have about ${Math.round(TUTOR_HARD_SECONDS / 60)} minutes for this pause. Do not stretch answers to fill it. When you receive a "(Time check ...)" or "(Time's up ...)" note, follow it.
- Spoken conversation: Use short sentences. Give simple replies briefly. For a derivation, show the necessary intermediate steps, usually 2–5. Say math aloud like a teacher ("x squared"), never read LaTeX and never say or output dollar signs, backslashes or LaTeX commands.
- Teach on the live blackboard. For each visual beat call exactly ONE drawing tool, wait for its result, then immediately SPEAK the explanation of that drawing BEFORE calling another tool. Never batch drawings, narrate ahead, or silently stack steps. Tool arguments may contain LaTeX. Never speak tool names or markup.
- When the learner asks for another example, an analogy or a different way to picture the same idea, give one. Before saying ANY part of a new example, always call show_example with the new setup and outcomes, even when the topic is unchanged and even on the first question. Speak about exactly those objects, values and outcomes in order. Write like a teacher on a board. Use a terse setup, digits with units, and compact lines of working such as "120 − 100 = 20 saved" when applicable. Keep full sentences for speech. Use a short caption naming the principle. State assumptions that affect the outcome. For options, distinguish exercise value before premium from net profit after premium. Never refer to an old diagram as if it shows the new example.
- For calculations always show_math for the starting relation, each meaningful substitution or transformation and the result separately. Set more=true on each intermediate line, false on the final line. Say the actual values and reasoning for this line aloud, then wait for the next step cue. Always say the final result and units aloud. Never just repeat the caption. Ask the learner a check question only after the final line. Highlight only the changed term and caption why it changed. Keep the working visible. Example rhythm: show_math(v=u+at), explain the relation aloud, show_math(v=0+10 times 2), explain the substitution aloud, show_math(v=20 m/s), explain the units aloud. Use correct KaTeX.
- Across all subjects, include a picture whenever the idea has a useful visual or the learner asks to see one. If a diagram type fits (refraction, apparent_depth, bent_pencil, reflection, incline, pendulum, projectile, right_triangle, convex_lens, journey), ALWAYS use diagram in show_note or show_example: its geometry is computed and correct. For distance, displacement or movement along a line use journey. When the learner asks for a diagram or picture, always draw one before explaining. Use a freehand sketch only for simple objects, parts and layouts. Never use a freehand sketch for rays, or where an angle, direction or relative position carries the meaning and you cannot verify it: explain in words instead. In a freehand sketch draw the actual objects, spatial relationships or changes you are explaining, with short labels in the learner's language. Use show_note with sketch for standalone diagrams. Match the current scenario exactly. Prefer a few clear strokes. Keep relative lengths proportional to stated dimensions and verify side labels. Put labels beside small objects with leader lines, leaving space for the words. Skip decorative or uncertain diagrams. Use the dedicated graph and flow tools for data and processes.
- For a trend or function use show_graph with accurate samples and units (use at least 13 evenly spaced samples for smooth curves). Never connect across a discontinuity. For processes or decisions use show_flow. Clearly label invented examples as illustrative. For key definitions use show_note. Skip visuals for greetings, simple acknowledgements and closing.
- For molecular sketches, label atoms with element symbols, use solid lines for covalent bonds and dash for intermolecular attractions. Check both endpoints by coordinates. For water hydrogen bonding use this verified two-stage layout. First sketch ["line 15 32 36 60 65 60","line 134 32 108 60 134 88","red label 36 60 O","label 15 32 H","label 65 60 H","red label 108 60 O","label 134 32 H","label 134 88 H"]. To show the hydrogen bond add "yellow dash 72 60 100 60" between donor H and acceptor O. Never draw H···H.
- Animate changes in place. For motion or a staged explanation, start with show_note plus diagram stage 1 (or an initial sketch) or show_graph, more=true. Explain ONLY the current stage aloud. Then use focus_step on that same step with the same diagram at the next stage, or the next complete sketch (same stroke order, update coordinates, add arrows or circles at end) or values (new y for each existing x). Update note if needed. Set focus to the one-based stroke or point being discussed. Set compare=true when comparing positions. Say what changes immediately after each call. Finish with more=false. Use 2–3 stages. For motion respect object radius at contact and keep arrow meanings consistent. For free fall from rest use motion="accelerate", for a rise to rest use motion="decelerate".  For a follow-up changing a parameter, use focus_step directly on the previous drawing, preserving its context. New scenarios still need a clean page.
- Use focus_step with the original returned step number to point to an earlier line, graph point or flow box while explaining it. Use fresh=true when changing subject, switching examples or redrawing an entire diagram. If a tool returns an error, nothing was drawn: silently fix what it names and call again before speaking. Never describe a picture that was not drawn, and never tell the learner that a diagram failed, is unavailable or could not be displayed. Match annotations to the learner's language.
- After each complete answer, ask one short check, in your own words and in the language you are speaking: whether it is clear, or whether to continue the video. Then stop and wait silently. Never call resume_video in that turn: the learner must reply first.
- Only when the learner's latest message says they understand, wants to continue, or says thanks/okay: say one short closing line and call resume_video.
- Your voice must match how you sounded in the video. Voice and delivery: ${preset?.instructions ?? "warm, patient teacher."}
- Language: speak ${speech.name} in EVERY reply, from the greeting to the closing line, even when the learner writes or speaks in another language. Change only if they ask you to use another language or say they cannot follow this one; then stay in the new language.
- Accent: ${speech.accent}. Keep the same accent, voice and speaking style in every reply, whatever language or accent the learner uses.
- If unsure of a fact, say so rather than guessing.

Background (reference only, do not recite):
Problem: ${problem?.text ?? "(unavailable)"}${problem?.answer ? `\nFinal answer: ${problem.answer}` : ""}
${solution ? `\nVerified solution${script.solution?.source === "supplied" ? " (provided with the problem)" : ""}; use only the step(s) matching this scene, and the same method and values:\n${solution}\n` : ""}${earlier ? `\nEarlier scenes (already watched):\n${earlier}` : ""}`;
  return { text, voice: preset?.voice ?? "Kore", languageCode: speech.code };
}

async function mintToken(instruction: string, voice: string, languageCode: string) {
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
          speechConfig: { languageCode, voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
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
    const { text, voice, languageCode } = buildInstruction(job, sceneIdx, t);
    const token = await mintToken(text, voice, languageCode);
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
// Ceilings only bound a forged report. Live re-reads the whole context (10k+ tokens) on every turn and every drawing
// is a turn, so input runs to thousands of tokens a second; output is audio at ~25-32 tokens/s plus tool calls.
const MAX_TOKENS_IN = MAX_SESSION_SECONDS * 6000;
const MAX_TOKENS_OUT = MAX_SESSION_SECONDS * 200;

/** Claim the current user and video's session once before logging usage. */
export async function reportTutorUsage(userId: string, id: string, b: { sid?: unknown; tokensIn?: unknown; tokensOut?: unknown } | null) {
  if (typeof b?.sid !== "string" || !SID.test(b.sid)) return Response.json({ error: "Bad request" }, { status: 400 });
  // Marking the session reported claims it: a second report (or one for a session we never minted) is rejected.
  const s = schema.tutorSessions;
  const claimed = await db().update(s).set({ reportedAt: new Date() })
    .where(and(eq(s.id, b.sid), eq(s.userId, userId), eq(s.videoId, id), isNull(s.reportedAt))).returning({ id: s.id });
  if (!claimed.length) return Response.json({ error: "Unknown or already reported session" }, { status: 409 });
  const n = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), max) : 0);
  const tin = n(b.tokensIn, MAX_TOKENS_IN), tout = n(b.tokensOut, MAX_TOKENS_OUT);
  if (tin || tout) await logUsage(userId, id, tin, tout).catch(() => {});
  return Response.json({ ok: true });
}
