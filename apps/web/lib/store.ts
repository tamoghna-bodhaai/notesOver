"use client";
/**
 * Client-side store for notesOver. Extraction (/api/extract) and scripting (/api/script)
 * call OpenRouter via Next route handlers; the rest of the pipeline is still simulated.
 * Originally a client-side mock of the notesOver API (ARCHITECTURE.md §6).
 * State persists to localStorage so the app is fully usable before the
 * FastAPI backend exists. Each function maps 1:1 to an endpoint so swapping
 * in real fetch calls is mechanical.
 */
import { useSyncExternalStore } from "react";
import type { Material, Problem, Settings, Video, VideoStage, VoicePrompt, VoiceProfile, Scene } from "./types";

type State = {
  materials: Material[];
  problems: Problem[];
  videos: Video[];
  voice: VoiceProfile;
  settings: Settings;
};

const KEY = "notesover:v1";
const initial: State = {
  materials: [],
  problems: [],
  videos: [],
  voice: { status: "none", consent: false, clipsDone: [] },
  settings: { theme: "dark", notifications: true, pttMode: "hold", onboarded: false },
};

let state: State = initial;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...initial, ...JSON.parse(raw) };
  } catch {}
}
function set(fn: (s: State) => State) {
  state = fn(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); }

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => { load(); return sel(state); },
    () => sel(initial),
  );
}

export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

const uid = () => Math.random().toString(36).slice(2, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Materials (POST /materials, GET /materials/:id/problems) ---------------- */

const SAMPLE_PROBLEMS: Omit<Problem, "id" | "materialId">[] = [
  { text: "Find $\\dfrac{d}{dx}\\left(x^2 \\sin x\\right)$ and explain why the product rule works.", tags: ["calculus", "derivatives"] },
  { text: "A ball is thrown at $20\\,\\text{m/s}$ at $45^\\circ$. How far does it travel before landing? Take $g = 9.8\\,\\text{m/s}^2$.", answer: "$R = v^2/g \\approx 40.8\\,\\text{m}$", tags: ["physics", "simulation"] },
  { text: "Show that the area under $y = \\sin x$ from $0$ to $\\pi$ equals $2$.", answer: "$\\int_0^\\pi \\sin x\\,dx = 2$", tags: ["calculus", "integrals", "graph"] },
  { text: "What does the matrix $\\begin{pmatrix}0 & -1\\\\ 1 & 0\\end{pmatrix}$ do to the plane? Find its eigenvalues.", tags: ["linear algebra", "geometry"] },
  { text: "Two dice are rolled. What is the probability that the sum is $7$, given that at least one die shows a $3$?", answer: "$2/11$", tags: ["probability"] },
];

function guessKind(name: string): Material["kind"] {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "pdf";
  if (/\.(png|jpe?g|heic|webp|gif)$/.test(n)) return "image";
  if (n.endsWith(".docx")) return "docx";
  return "text";
}

function splitText(raw: string): Omit<Problem, "id" | "materialId">[] {
  const parts = raw
    .split(/\n\s*\n|\n(?=\s*(?:\d+[.)]|Q\d*[:.]))/i)
    .map((p) => p.replace(/^\s*(?:\d+[.)]|Q\d*[:.])\s*/i, "").trim())
    .filter((p) => p.length > 12);
  return parts.slice(0, 20).map((text) => ({ text, tags: inferTags(text) }));
}

function inferTags(t: string): string[] {
  const s = t.toLowerCase();
  const tags: string[] = [];
  if (/deriv|integr|limit|d\/dx|\\int|\\frac\{d/.test(s)) tags.push("calculus");
  if (/velocity|force|mass|thrown|spring|pendulum|m\/s/.test(s)) tags.push("physics");
  if (/matrix|vector|eigen/.test(s)) tags.push("linear algebra");
  if (/probab|dice|coin|random/.test(s)) tags.push("probability");
  if (/graph|plot|curve|area/.test(s)) tags.push("graph");
  return tags.length ? tags : ["general"];
}

/** Returns the material id immediately; extraction continues in the background. */
export function uploadMaterial(file: File): string {
  const id = uid();
  const kind = guessKind(file.name);
  set((s) => ({ ...s, materials: [{ id, name: file.name, kind, createdAt: Date.now(), status: "extracting", problemIds: [] }, ...s.materials] }));
  void extract(id, kind, file);
  return id;
}

type Extracted = Omit<Problem, "id" | "materialId">[];

/** POST /api/extract. Returns null when the server has no OpenRouter key (offline demo mode). */
async function apiExtract(body: FormData | { text: string }): Promise<Extracted | null> {
  const res = await fetch("/api/extract", body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 503) return null;
  if (!res.ok) throw new Error(data.error || `Extraction failed (${res.status})`);
  return data.problems as Extracted;
}

function finishMaterial(id: string, extracted: Extracted) {
  const problems: Problem[] = extracted.map((p) => ({ ...p, id: uid(), materialId: id }));
  set((s) => ({
    ...s,
    problems: [...s.problems.filter((p) => p.materialId !== id), ...problems],
    materials: s.materials.map((m) => (m.id === id ? { ...m, status: "ready", error: undefined, problemIds: problems.map((p) => p.id) } : m)),
  }));
}

function failMaterial(id: string, error: string) {
  set((s) => ({ ...s, materials: s.materials.map((m) => (m.id === id ? { ...m, status: "failed", error } : m)) }));
}

function sampleProblems(): Extracted {
  const n = 3 + Math.floor(Math.random() * 3);
  const start = Math.floor(Math.random() * SAMPLE_PROBLEMS.length);
  return Array.from({ length: n }, (_, i) => SAMPLE_PROBLEMS[(start + i) % SAMPLE_PROBLEMS.length]);
}

async function extract(id: string, kind: Material["kind"], file: File) {
  try {
    const fd = new FormData();
    fd.append("file", file);
    let extracted = await apiExtract(fd);
    if (extracted === null) {
      // No API key: local fallback so the UI stays usable.
      await sleep(1500);
      extracted = kind === "text" ? splitText(await file.text()) : [];
      if (!extracted.length) extracted = sampleProblems();
    }
    if (!extracted.length) return failMaterial(id, "We couldn't find any problems in that file.");
    finishMaterial(id, extracted);
  } catch (e) {
    failMaterial(id, e instanceof Error ? e.message : "Something went wrong reading that file.");
  }
}

export function addTextMaterial(title: string, text: string): string {
  const id = uid();
  set((s) => ({ ...s, materials: [{ id, name: title || "Pasted notes", kind: "text", createdAt: Date.now(), status: "extracting", problemIds: [] }, ...s.materials] }));
  void (async () => {
    try {
      let extracted = await apiExtract({ text });
      if (extracted === null) { extracted = splitText(text); if (!extracted.length) extracted = [{ text, tags: inferTags(text) }]; }
      if (!extracted.length) return failMaterial(id, "We couldn't find any problems in that text.");
      finishMaterial(id, extracted);
    } catch (e) {
      failMaterial(id, e instanceof Error ? e.message : "Something went wrong reading that text.");
    }
  })();
  return id;
}

export function deleteMaterial(id: string) {
  set((s) => ({ ...s, materials: s.materials.filter((m) => m.id !== id), problems: s.problems.filter((p) => p.materialId !== id) }));
}

/* ---------------- Videos (POST /videos, GET /videos/:id, WS events) ---------------- */

export const STAGES: { key: VideoStage; label: string }[] = [
  { key: "understanding", label: "Understanding" },
  { key: "planning", label: "Planning scenes" },
  { key: "script", label: "Writing script" },
  { key: "voicing", label: "Voicing" },
  { key: "animating", label: "Animating" },
  { key: "finalizing", label: "Finalizing" },
];

// Simulated stage durations (seconds). Real pipeline: 3–8 minutes.
const STAGE_SECS: Record<Exclude<VideoStage, "done">, number> = {
  understanding: 4, planning: 6, script: 6, voicing: 8, animating: 0, finalizing: 5,
};
const SCENE_SECS = 4;

function makeScenes(p: Problem, length: Video["length"]): Scene[] {
  const titles = ["The question", "Building intuition", "A picture of it", "The key step", "Working it out", "Checking the answer", "Why it matters"];
  const n = length === "short" ? 4 : length === "medium" ? 6 : 7;
  const plain = p.text.replace(/\$[^$]*\$/g, "this").slice(0, 80);
  const lines = [
    `Let's look at this problem: ${plain}… What is it really asking?`,
    "Before any formulas, let's get a feel for what's going on.",
    "Here's a picture. Watch what happens as we change things a little.",
    "And here's the key insight… notice how these two pieces fit together.",
    "Now we can write it down carefully, one step at a time.",
    "Let's check that this makes sense. Does the answer behave the way we'd expect?",
    "And that's the idea. Once you see it this way, it's hard to unsee.",
  ];
  const pick = n === 4 ? [0, 2, 3, 5] : n === 6 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
  return pick.map((i, idx) => ({ idx, title: titles[i], narration: lines[i], duration: 8 + ((i * 7) % 6), status: "pending" }));
}

export function createVideo(problemId: string, length: Video["length"], style: Video["style"]): string {
  const p = state.problems.find((x) => x.id === problemId);
  if (!p) throw new Error("Problem not found");
  const id = uid();
  const scenes = makeScenes(p, length);
  const total = Object.values(STAGE_SECS).reduce((a, b) => a + b, 0) + scenes.length * SCENE_SECS;
  const title = p.text.replace(/\$[^$]*\$/g, "…").replace(/\s+/g, " ").slice(0, 60);
  const v: Video = { id, problemId, title, createdAt: Date.now(), status: "running", stage: "understanding", length, style, scenes, startedAt: Date.now(), etaSeconds: total };
  set((s) => ({ ...s, videos: [v, ...s.videos] }));
  void writeScript(id, p, length, style);
  return id;
}

/** POST /api/script: replaces the placeholder plan with the LLM's title and narration. Keeps placeholders if no key. */
async function writeScript(id: string, p: Problem, length: Video["length"], style: Video["style"]) {
  try {
    const res = await fetch("/api/script", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ problem: p.text, answer: p.answer, length, style }) });
    if (res.status === 503) return;
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Script failed (${res.status})`);
    set((s) => ({
      ...s,
      videos: s.videos.map((v) => {
        if (v.id !== id) return v;
        const scenes: Scene[] = data.scenes.map((sc: Scene & { visual?: string }) => ({ idx: sc.idx, title: sc.title, narration: sc.narration, visual: sc.visual, duration: sc.duration, status: "pending" }));
        // Keep the pipeline clock consistent if the scene count changed.
        const etaSeconds = v.etaSeconds + (scenes.length - v.scenes.length) * SCENE_SECS;
        return { ...v, title: data.title || v.title, scenes, etaSeconds };
      }),
    }));
  } catch (e) {
    console.warn("[notesOver] script generation failed, keeping placeholder script:", e);
  }
}

/** Derive live pipeline state from elapsed time (stands in for WS /videos/:id/events). */
export function liveVideo(v: Video, now: number): Video {
  if (v.status === "done" || v.status === "failed") return v;
  let t = (now - v.startedAt) / 1000;
  const scenes = v.scenes.map((s) => ({ ...s }));
  for (const st of STAGES) {
    const k = st.key as Exclude<VideoStage, "done">;
    const dur = k === "animating" ? scenes.length * SCENE_SECS : STAGE_SECS[k];
    if (t < dur) {
      let sub = "";
      if (k === "animating") {
        const i = Math.floor(t / SCENE_SECS);
        scenes.forEach((s, j) => (s.status = j < i ? "done" : j === i ? "rendering" : "pending"));
        // Pretend scene 3 needs one repair pass.
        if (i === 2 && t % SCENE_SECS > SCENE_SECS / 2) scenes[i].status = "retrying";
        sub = scenes[i].status === "retrying" ? "Fixing an animation…" : `Scene ${i + 1}/${scenes.length}: ${scenes[i].title.toLowerCase()}`;
      } else {
        sub = { understanding: "Reading the problem and your notes", planning: "Choosing visuals and pacing", script: "Finding the right words", voicing: "Speaking in your voice", finalizing: "Adding captions and stitching scenes" }[k as string] ?? "";
        if (k === "finalizing") scenes.forEach((s) => (s.status = "done"));
      }
      return { ...v, stage: k, subStatus: sub, scenes };
    }
    t -= dur;
  }
  return { ...v, status: "done", stage: "done", subStatus: undefined, scenes: scenes.map((s) => ({ ...s, status: "done" })) };
}

export function persistIfDone(v: Video) {
  if (v.status !== "done") return;
  const stored = state.videos.find((x) => x.id === v.id);
  if (stored && stored.status !== "done") set((s) => ({ ...s, videos: s.videos.map((x) => (x.id === v.id ? v : x)) }));
}

export function regenerateScene(videoId: string, idx: number) {
  set((s) => ({
    ...s,
    videos: s.videos.map((v) => {
      if (v.id !== videoId) return v;
      // Re-run only animating+finalizing for that scene.
      const pre = STAGE_SECS.understanding + STAGE_SECS.planning + STAGE_SECS.script + STAGE_SECS.voicing + idx * SCENE_SECS;
      return { ...v, status: "running", stage: "animating", startedAt: Date.now() - pre * 1000 };
    }),
  }));
}

export function deleteVideo(id: string) { set((s) => ({ ...s, videos: s.videos.filter((v) => v.id !== id) })); }

/* ---------------- Voice (GET /voice/prompts, POST /voice/clips, POST /voice/clone) ---------------- */

export const VOICE_PROMPTS: VoicePrompt[] = [
  { id: "p1", text: "Let's see why this actually works.", emotion: "Curious" },
  { id: "p2", text: "Imagine a ball rolling slowly down a curved hill.", emotion: "Calm" },
  { id: "p3", text: "And suddenly, everything clicks into place!", emotion: "Excited" },
  { id: "p4", text: "But wait, what happens if we push it just a little further?", emotion: "Questioning" },
  { id: "p5", text: "This is the key idea, so it's worth slowing down.", emotion: "Emphatic" },
  { id: "p6", text: "The quick brown fox jumps over the lazy dog.", emotion: "Calm" },
  { id: "p7", text: "Notice how the area grows as we stretch the rectangle.", emotion: "Curious" },
  { id: "p8", text: "Isn't it strange that such a simple rule hides so much?", emotion: "Questioning" },
  { id: "p9", text: "Three, two, one, and the vectors all line up perfectly.", emotion: "Excited" },
  { id: "p10", text: "Physics is just geometry wearing a disguise.", emotion: "Emphatic" },
  { id: "p11", text: "We'll zoom in until the curve looks almost like a straight line.", emotion: "Calm" },
  { id: "p12", text: "Why should the answer be exactly two, and not something else?", emotion: "Questioning" },
  { id: "p13", text: "Judge the size of each jagged piece, then add them up.", emotion: "Calm" },
  { id: "p14", text: "That's the beautiful part: it works for every single case!", emotion: "Excited" },
  { id: "p15", text: "Keep your eye on the yellow point as it moves.", emotion: "Emphatic" },
];
export const CONSENT_TEXT = "I'm creating a copy of my own voice for notesOver, and I agree to its use for my videos.";

export function setConsent() { set((s) => ({ ...s, voice: { ...s.voice, consent: true, status: "enrolling" } })); }

export type ClipQC = { ok: true } | { ok: false; reason: string };

/** Mirrors server-side QC (SNR / clipping / silence / WER). Here we only have duration & level. */
export async function submitClip(promptId: string, blob: Blob | null, durationMs: number, peak: number): Promise<ClipQC> {
  await sleep(500);
  if (durationMs < 1200) return { ok: false, reason: "That was a bit short. Try reading the whole sentence." };
  if (blob && peak < 0.02) return { ok: false, reason: "Too quiet. Move closer." };
  if (peak > 0.98) return { ok: false, reason: "That clipped a little. Try a touch softer?" };
  if (promptId !== "consent") set((s) => ({ ...s, voice: { ...s.voice, clipsDone: Array.from(new Set([...s.voice.clipsDone, promptId])) } }));
  return { ok: true };
}

export async function cloneVoice() {
  await sleep(2500);
  set((s) => ({ ...s, voice: { ...s.voice, status: "ready" } }));
}

export function resetVoice() { set((s) => ({ ...s, voice: { status: "none", consent: false, clipsDone: [] } })); }

/* ---------------- Settings ---------------- */
export function updateSettings(p: Partial<Settings>) { set((s) => ({ ...s, settings: { ...s.settings, ...p } })); }

export function deleteAllData() { set(() => initial); }
