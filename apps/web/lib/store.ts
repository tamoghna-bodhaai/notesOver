"use client";
/**
 * Client-side store for xplAIn. Extraction, voice cloning and video rendering run on the local
 * Next server (/api/*), which drives OpenRouter and the Python worker. When the server can't
 * (no API key, no ffmpeg/uv, no voice yet) each flow falls back to an offline simulation.
 * Originally a client-side mock of the xplAIn API (ARCHITECTURE.md §6).
 * State persists to a SQLite database on the Next server (/api/state, data/notesover.db), with an
 * IndexedDB copy as an offline cache, so the app is fully usable before the
 * FastAPI backend exists. Each function maps 1:1 to an endpoint so swapping
 * in real fetch calls is mechanical.
 */
import { useSyncExternalStore } from "react";
import { showBloom } from "@/lib/toasts";
import { inStudentApp, workspacePath } from "./workspace";
import { clearSourceFiles, deleteSourceFile, getSourceFile, putSourceFile } from "./source-files";
import { DEFAULT_PRESET, presetById } from "./presets";
import { normalizeProblemText } from "./problem-text";
import { figureSourceKind } from "./problem-figures";
import { localRoute, resolveAction, type Route } from "./chatRouting";
import { proposalInstructions, type ProposalDraft } from "./videoProposal";
import type { Attachment, Caps, ExplainMode, Material, Message, Problem, SendOpts, Settings, Thread, ThreadStudy, Video, VideoProposal, VideoStage, VoicePrompt, VoiceProfile, Scene } from "./types";

type State = {
  materials: Material[];
  problems: Problem[];
  videos: Video[];
  threads: Thread[];
  voice: VoiceProfile;
  settings: Settings;
  caps: Caps | null;
};

const KEY = "notesover:v1";
const initial: State = {
  materials: [],
  problems: [],
  videos: [],
  threads: [],
  voice: { status: "none", consent: false, clipsDone: [] },
  settings: { theme: "light", notifications: true, pttMode: "hold", narrator: DEFAULT_PRESET },
  caps: null,
};

let state: State = initial;
let loaded = false; // load started
let ready = false; // saved state read (or none found)
let pending: ((s: State) => State)[] = []; // updates made before the saved state arrived
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let markReady: () => void = () => {};
const whenReady = new Promise<void>((r) => { markReady = r; });

/*
 * The SQLite database on the server is the source of truth. IndexedDB holds a browser copy used when
 * the server is unreachable. (localStorage was dropped: it is capped at ~5 MB per origin and
 * localhost:3000 is shared with other dev apps, so every write failed silently once it filled up.)
 */
const DB = "notesover", STORE = "kv";
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(): Promise<unknown> {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function idbPut(v: unknown) {
  const db = await idb();
  return new Promise<void>((res, rej) => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).put(v, KEY); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}

function hydrate(saved: Record<string, unknown> | null) {
  if (saved) {
    state = { ...initial, ...saved, settings: { ...initial.settings, ...(saved.settings as Settings) } } as State;
    state.problems = state.problems.map((problem) => ({
      ...problem,
      text: normalizeProblemText(problem.text),
      answer: problem.answer && normalizeProblemText(problem.answer),
      solution: problem.solution && normalizeProblemText(problem.solution),
    }));
    // One-time move to the new light theme as default.
    if (!saved.themeV2) { state.settings.theme = "light"; (state as State & { themeV2?: boolean }).themeV2 = true; }
    // Extraction and chat routing run in the page, so a reload kills them. Resume them once loaded (see resumeInterrupted).
    interrupted = {
      materials: state.materials.filter((m) => m.status === "extracting").map((m) => m.id),
      turns: state.threads.flatMap((t) => t.messages.filter((m) => m.status === "thinking").map((m) => ({ tid: t.id, mid: m.id }))),
    };
  }
  // Older chats started from a file are titled "image.png": name them after their problem instead.
  state = { ...state, threads: state.threads.map((t) => {
    if (!looksLikeFile(t.title)) return t;
    const pid = t.messages.flatMap((m) => m.problemIds ?? [])[0];
    const p = pid && state.problems.find((x) => x.id === pid);
    return p ? { ...t, title: problemTitle(p.text) } : t;
  }) };
  for (const fn of pending) state = fn(state);
  pending = [];
  ready = true;
  markReady();
  if (saved || state !== initial || dirtyServer) persist();
  emit();
  void resumeInterrupted();
}

let interrupted: { materials: string[]; turns: { tid: string; mid: string }[] } = { materials: [], turns: [] };
const CUT = "This was interrupted when the page reloaded.";

/** Restart extractions from the saved originals; re-run chat turns that only read files (no paid work starts without a pick). */
async function resumeInterrupted() {
  const { materials, turns } = interrupted;
  interrupted = { materials: [], turns: [] };
  if (!materials.length && !turns.length) return;
  // Several tabs reloading together would each resume (and pay for) the same work: only the tab holding the lock does it.
  if (typeof navigator !== "undefined" && navigator.locks) {
    const got = await navigator.locks.request("xplain-resume", { ifAvailable: true }, async (lock) => {
      if (lock) await resumeNow(materials, turns);
      return !!lock;
    });
    // Another tab is resuming: wait for it to finish, then copy its results from the server.
    if (!got) await navigator.locks.request("xplain-resume", () => adoptResumed(materials, turns));
    return;
  }
  await resumeNow(materials, turns);
}

async function adoptResumed(materials: string[], turns: { tid: string; mid: string }[]) {
  await sleep(1000); // let the other tab's last save land
  try {
    const r = await fetch("/api/state", { cache: "no-store" });
    const remote = r.ok ? ((await r.json()).state as State | null) : null;
    if (!remote) return;
    set((s) => ({
      ...s,
      materials: s.materials.map((m) => (materials.includes(m.id) && remote.materials.find((x) => x.id === m.id)) || m),
      problems: [...s.problems, ...remote.problems.filter((p) => materials.includes(p.materialId) && !s.problems.some((x) => x.id === p.id))],
      videos: [...s.videos, ...remote.videos.filter((v) => !s.videos.some((x) => x.id === v.id))],
      threads: s.threads.map((t) => {
        const rt = remote.threads.find((x) => x.id === t.id);
        if (!rt || !turns.some((x) => x.tid === t.id)) return t;
        return { ...t, messages: t.messages.map((m) => (turns.some((x) => x.mid === m.id) && rt.messages.find((x) => x.id === m.id)) || m) };
      }),
    }));
  } catch {}
}

async function resumeNow(materials: string[], turns: { tid: string; mid: string }[]) {
  await Promise.all(materials.map(async (id) => {
    if (!(await runExtraction(id))) failMaterial(id, `${CUT} The original file isn't available here, so please upload it again.`);
  }));
  for (const { tid, mid } of turns) {
    const t = state.threads.find((x) => x.id === tid);
    const i = t?.messages.findIndex((m) => m.id === mid) ?? -1;
    const user = i > 0 ? t!.messages[i - 1] : undefined;
    if (user?.role === "user" && user.attachments?.length) retryTurn(tid, mid);
    else patchMessage(tid, mid, { status: "failed", text: `${CUT} Tap Try again to continue.` });
  }
}

type Snapshot = Record<string, unknown>;
/** `owner` is the user id the cache belongs to, so a shared browser never shows or uploads someone else's data. */
type CachedState = { format: 2; state: Snapshot; base: Snapshot | null; pending: boolean; owner?: string };
let base: Snapshot | null = null;
let owner: string | undefined;
export const workspaceOwner = () => owner;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> | null = null;
let dirtyServer = false;
let deleting = false;
let again = false;
const snapshot = (): Snapshot => JSON.parse(JSON.stringify(state));
const cached = (data: Snapshot, pending: boolean): CachedState => ({ format: 2, state: data, base, pending, owner });

async function saveServer(data: Snapshot) {
  const r = await fetch("/api/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ base, state: data }) });
  if (!r.ok) throw new Error(`Database save failed (${r.status})`);
}

/** Forget this browser's cached copy (on sign-out), so the next person on this device starts clean. */
export async function clearLocalCache() {
  deleting = true;
  await saving;
  try { await idbPut(null); } catch {}
  try { localStorage.removeItem(KEY); } catch {}
}

/** Session ended or never started: go to sign-in, then come back here. */
function toLogin() {
  const p = window.location.pathname;
  if (p === "/login" || p === "/" || p.startsWith("/l/")) return;
  window.location.assign(`/login?next=${encodeURIComponent(p + window.location.search)}`);
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  void (async () => {
    let local: Snapshot | null = null;
    try { local = (await idbGet()) as Snapshot | null; } catch {}
    if (!local) {
      try { const old = localStorage.getItem(KEY); if (old) local = JSON.parse(old); } catch {}
    }
    let cache = local?.format === 2 ? local as unknown as CachedState : null;
    let saved = cache?.state ?? local;
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (r.status === 401) { toLogin(); return; }
      if (!r.ok) throw new Error("Database is unavailable");
      const body = (await r.json()) as { state: Snapshot | null; userId?: string; authMode?: string };
      owner = body.userId;
      // Drop a cache that belongs to another account (ownerless caches predate sign-in and only carry over in demo mode).
      const theirs = cache ? (cache.owner ? cache.owner !== owner : body.authMode !== "demo") : (!!local && body.authMode !== "demo");
      if (theirs) { cache = null; saved = null; local = null; void idbPut(null).catch(() => {}); try { localStorage.removeItem(KEY); } catch {} }
      base = cache?.base ?? (cache ? null : local);
      let remote = body.state;
      // Replay an interrupted/offline write against its original baseline before adopting the server copy.
      if (cache?.pending) {
        await saveServer(cache.state); base = cache.state;
        const again = await fetch("/api/state", { cache: "no-store" });
        if (again.ok) remote = ((await again.json()) as { state: Snapshot | null }).state;
      }
      base = remote;
      if (remote) saved = remote;
      else if (saved) dirtyServer = true;
    } catch { base = cache?.base ?? (cache ? null : local); dirtyServer = !!saved && !!owner; }
    hydrate(saved);
  })();
}

function flush() {
  if (deleting) return;
  if (saving) { again = true; return; }
  const data = snapshot();
  dirtyServer = true;
  saving = (async () => {
    try { await idbPut(cached(data, true)); } catch {}
    try {
      await saveServer(data);
      base = data;
      dirtyServer = false;
      tabs?.postMessage(data); // other open tabs adopt what was just saved
      try { await idbPut(cached(data, false)); localStorage.removeItem(KEY); } catch {}
    } catch {
      if (!deleting) setTimeout(persist, 3000);
    }
  })().finally(() => {
    saving = null;
    if (again) { again = false; flush(); }
  });
}
function persist() {
  if (deleting || writeTimer) return;
  writeTimer = setTimeout(() => { writeTimer = null; flush(); }, 300);
}
if (typeof window !== "undefined") window.addEventListener("pagehide", () => {
  if (deleting || !ready || (!writeTimer && !dirtyServer && !saving)) return;
  const data = snapshot();
  void idbPut(cached(data, true)).catch(() => {});
  if (!saving) {
    const body = JSON.stringify({ base, state: data });
    navigator.sendBeacon("/api/state", new Blob([body], { type: "application/json" }));
  }
});

/** Keeps open tabs in step: each tab posts what it saved; idle tabs adopt it (tabs with unsaved edits keep theirs, and the server merges). */
const tabs = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("xplain-state") : null;
tabs?.addEventListener("message", (e: MessageEvent<Snapshot>) => {
  if (!ready || deleting || saving || writeTimer || dirtyServer) return;
  base = e.data;
  state = { ...(e.data as unknown as State), caps: state.caps };
  void idbPut(cached(e.data, false)).catch(() => {});
  emit();
});

function set(fn: (s: State) => State) {
  load();
  if (!ready) pending.push(fn); // replayed on top of saved data so nothing gets overwritten
  state = fn(state);
  if (ready) persist();
  emit();
}
function subscribe(l: () => void) { listeners.add(l); load(); return () => listeners.delete(l); }


/** Plain-text preview of Markdown+LaTeX: display ($$…$$) and inline ($…$) math become `with`. */
const stripMath = (t: string, w: string) => t.replace(/\$\$[\s\S]*?\$\$/g, ` ${w} `).replace(/\$[^$]*\$/g, w).replace(/\s+/g, " ").trim();

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => { load(); return sel(state); },
    () => sel(initial),
  );
}

/** True once saved data has been read, so pages don't flash "not found" before it arrives. */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => ready, () => false);
}

/* ---------------- Server capabilities (GET /api/health) ---------------- */

export async function refreshCaps(): Promise<Caps | null> {
  try {
    const r = await fetch("/api/health", { cache: "no-store" });
    const d = await r.json();
    const caps: Caps = { openrouter: !!d.openrouter, ffmpeg: !!d.ffmpeg, worker: !!d.worker, voice: !!d.voice, clone: !!d.clone };
    set((s) => ({ ...s, caps }));
    return caps;
  } catch { return null; }
}

/** Voice cloning is admin-only for now (the server reports it per user in /api/health). */
export function useCanClone() {
  return useStore((s) => !!s.caps?.clone);
}

/** The narrator to actually use: a cloned voice ("clone") only for accounts allowed to clone, else the default preset. */
export function resolveNarrator(narrator: string | undefined, canClone = !!state.caps?.clone): string {
  if (presetById(narrator)) return narrator!;
  return canClone && narrator === "clone" ? "clone" : DEFAULT_PRESET;
}

/** Real rendering needs the key and the worker toolchain, plus a built voice reference unless a preset narrates. */
export function canRender(c: Caps | null, narrator = DEFAULT_PRESET) {
  return !!(c && c.openrouter && c.worker && (presetById(narrator) ? true : c.voice));
}

const uid = () => Math.random().toString(36).slice(2, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Materials (POST /materials, GET /materials/:id/problems) ---------------- */

function guessKind(name: string): Material["kind"] {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "pdf";
  if (/\.(png|jpe?g|heic|webp|gif)$/.test(n)) return "image";
  if (n.endsWith(".docx")) return "docx";
  return "text";
}

function splitText(raw: string): Omit<Problem, "id" | "materialId">[] {
  if (raw.length > 60_000) throw new Error("Split notes over 60,000 characters into smaller sections.");
  const parts = raw
    .split(/\n\s*\n|\n(?=\s*(?:\d+[.)]|Q\d*[:.]))/i)
    .map((p) => p.replace(/^\s*(?:\d+[.)]|Q\d*[:.])\s*/i, "").trim())
    .filter((p) => p.length > 12);
  if (parts.length > 20) throw new Error("Split notes with more than 20 problems into smaller sections.");
  return parts.map((text) => ({ text, tags: inferTags(text) }));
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
  putSourceFile(id, file);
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

async function extract(id: string, kind: Material["kind"], file: File) {
  try {
    if (file.size > 15 * 1024 * 1024) return failMaterial(id, "Files must be 15 MB or smaller.");
    const fd = new FormData();
    fd.append("file", file);
    let extracted = await apiExtract(fd);
    if (extracted === null) {
      // No API key: local fallback so the UI stays usable.
      await sleep(1500);
      extracted = kind === "text" ? splitText(await file.text()) : [];
      if (!extracted.length) return failMaterial(id, "Extraction is unavailable. Connect the extraction service or paste the question as text.");
    }
    if (!extracted.length) return failMaterial(id, "We couldn't find any problems in that file.");
    finishMaterial(id, extracted);
  } catch (e) {
    failMaterial(id, e instanceof Error ? e.message : "Something went wrong reading that file.");
  }
}

async function extractText(id: string, text: string) {
  try {
    let extracted = await apiExtract({ text });
    if (extracted === null) { extracted = splitText(text); if (!extracted.length) extracted = [{ text, tags: inferTags(text) }]; }
    if (!extracted.length) return failMaterial(id, "We couldn't find any problems in that text.");
    finishMaterial(id, extracted);
  } catch (e) {
    failMaterial(id, e instanceof Error ? e.message : "Something went wrong reading that text.");
  }
}

export function addTextMaterial(title: string, text: string, studyText?: string): string {
  const id = uid();
  putSourceFile(id, new File([text], "pasted.txt", { type: "text/plain" }));
  set((s) => ({ ...s, materials: [{ id, name: title || "Pasted notes", kind: "text", pasted: true, studyText, createdAt: Date.now(), status: "extracting", problemIds: [] }, ...s.materials] }));
  void extractText(id, text);
  return id;
}

/** Re-run extraction from the saved original. Resolves false when the original isn't stored in this browser. */
async function runExtraction(id: string): Promise<boolean> {
  const m = state.materials.find((x) => x.id === id);
  const file = m && await getSourceFile(id);
  if (!m || !file) return false;
  set((s) => ({ ...s, materials: s.materials.map((x) => (x.id === id ? { ...x, status: "extracting", error: undefined } : x)) }));
  if (m.pasted) await extractText(id, await file.text());
  else await extract(id, m.kind, file);
  return true;
}

/** "Try again" on a failed material. Throws when the original has to be uploaded again. */
export async function retryMaterial(id: string) {
  if (!(await runExtraction(id))) throw new Error("The original file isn't saved in this browser. Please upload it again.");
}

export function updateProblem(id: string, text: string, answer?: string, solution?: string) {
  if (!text.trim()) throw new Error("Enter the question before saving.");
  set((s) => ({ ...s, problems: s.problems.map((p) => p.id === id ? { ...p, text: text.trim(), answer: answer?.trim() || undefined, solution: solution?.trim() || undefined } : p) }));
}

/** Videos made from a material's problems. They are kept (with their own title) when the material is deleted. */
export function videosForMaterial(s: { problems: Problem[]; videos: Video[] }, id: string) {
  const pids = new Set(s.problems.filter((p) => p.materialId === id).map((p) => p.id));
  return s.videos.filter((v) => pids.has(v.problemId));
}

export function deleteMaterial(id: string) {
  deleteSourceFile(id);
  set((s) => ({ ...s, materials: s.materials.filter((m) => m.id !== id), problems: s.problems.filter((p) => p.materialId !== id) }));
}

/* ---------------- Chat threads ---------------- */

function patchThread(id: string, fn: (t: Thread) => Thread) {
  set((s) => ({ ...s, threads: s.threads.map((t) => (t.id === id ? fn(t) : t)) }));
}
function patchMessage(threadId: string, msgId: string, patch: Partial<Message>) {
  patchThread(threadId, (t) => ({ ...t, messages: t.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m)) }));
}

/** Resolves once every material is ready or failed (extraction runs in the background). */
async function waitForMaterials(ids: string[], timeoutMs = 180_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (ids.every((id) => state.materials.find((m) => m.id === id)?.status !== "extracting")) return;
    await sleep(500);
  }
}

type Intent = { pick: number[]; instructions: string; length: Video["length"] | null; style: Video["style"] | null; examples?: boolean | null; reply: string; clarify: boolean };

/** Offline fallback for /api/intent: question numbers and a few keywords. */
function localIntent(text: string, n: number): Intent {
  const t = text.toLowerCase();
  const nums = [...t.matchAll(/(?:q|question|problem|ques|#|no\.?)\s*(\d{1,2})/g)].map((m) => Number(m[1]) - 1).filter((i) => i >= 0 && i < n);
  const pick = nums.length ? [...new Set(nums)].slice(0, 3) : /\ball\b/.test(t) ? Array.from({ length: Math.min(n, 3) }, (_, i) => i) : n === 1 ? [0] : [];
  const length = /quick|short|brief|fast|summary/.test(t) ? "short" : /deep|detail|thorough|in depth/.test(t) ? "deep" : null;
  const style = /eli5|like i'?m (5|five)|simple words|for a (kid|child)|first time|beginner/.test(t) ? "eli5" : /every step|rigor|proof|step by step|derive/.test(t) ? "rigorous" : /intuit|visual|picture|idea/.test(t) ? "intuitive" : null;
  const examples = /with examples|give (some )?examples|some examples|more examples/.test(t) ? true : null;
  return { pick, instructions: text, length, style, examples, reply: "", clarify: !pick.length && n > 1 };
}

/** What a message wants: a text answer, a changed video, another problem from the sheet, something new, or something off-topic. */
async function routeMessage(text: string, problems: Problem[], current: number, history: { role: string; text: string }[], mode: ExplainMode, hasVideo: boolean): Promise<Route> {
  let route: Route | null = null;
  try {
    const res = await fetch("/api/intent", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "route", message: text, problems: problems.map((p) => p.text), current, history, chatMode: mode, hasVideo }) });
    if (res.ok) route = await res.json();
  } catch {}
  route ??= localRoute(text, mode, problems.length, hasVideo);
  // Nothing has been discussed yet, so there is nothing "current" to refer to.
  return route.about === "current" && !history.length && !problems.length && !hasVideo ? { ...route, about: "new" } : route;
}

/** Every problem this chat has seen so far (the whole worksheet for an upload), in sheet order. */
function threadProblems(thread: Thread, beforeIdx = thread.messages.length): Problem[] {
  const before = thread.messages.slice(0, beforeIdx);
  const ids = new Set(before.flatMap((m) => (m.role === "assistant" ? m.problemIds ?? [] : [])));
  // In chat mode files are discussed without picking a problem, so count the uploads themselves too.
  const mats = new Set([...state.problems.filter((p) => ids.has(p.id)).map((p) => p.materialId), ...before.flatMap((m) => m.attachments?.map((a) => a.materialId) ?? [])]);
  return state.problems.filter((p) => ids.has(p.id) || mats.has(p.materialId)).slice(-20);
}

/** A lesson chat references the original playback without adding a copy to the library. */
export async function openLessonChat(video: NonNullable<Message["lessonVideo"]>, question: Pick<Problem, "text" | "answer" | "solution">) {
  load();
  await whenReady;
  const existing = state.threads.find((t) => t.messages.some(({ lessonVideo: v }) =>
    v?.itemId === video.itemId && v.lessonId === video.lessonId && v.playbackId === video.playbackId));
  if (existing) return existing.id;
  const id = uid();
  const createdAt = Date.now();
  const problem: Problem = { ...question, id: uid(), materialId: id, tags: inferTags(question.text) };
  const message: Message = { id: uid(), role: "assistant", createdAt, status: "pick", text: "Your video is ready.",
    problemIds: [problem.id], lessonVideo: video };
  const thread: Thread = { id, createdAt, title: video.title, mode: "chat", messages: [message] };
  set((s) => ({ ...s, problems: [...s.problems, problem], threads: [thread, ...s.threads] }));
  return id;
}

function videoContext(messages: Message[]) {
  const videoIds = threadVideos(messages).map((v) => v.id);
  const lessonVideo = messages[0]?.lessonVideo;
  return { videoIds: videoIds.slice(-3), lessonVideo: videoIds.length < 3 ? lessonVideo : undefined };
}

/** Videos made in this chat that can still be discussed, oldest first. */
const threadVideos = (messages: Message[]) => messages.flatMap((m) => m.videoIds ?? []).flatMap((id) => state.videos.filter((v) => v.id === id && v.status !== "failed"));

/** The problem under discussion: the latest video's, else the latest one answered. */
function currentProblemId(messages: Message[]): string | undefined {
  const last = messages.filter((m) => m.role === "assistant" && (m.problemIds?.length || m.videoIds?.length)).at(-1);
  return state.videos.find((v) => v.id === last?.videoIds?.at(-1))?.problemId ?? last?.problemIds?.[0];
}

/** The conversation as the models see it: text turns plus a short note for each video or proposal. */
function chatHistory(messages: Message[], max = 16) {
  return messages.flatMap((m): { role: Message["role"]; text: string }[] => {
    if (m.role === "user") {
      const files = m.attachments?.length ? `[Shared: ${m.attachments.map((a) => a.name).join(", ")}]` : "";
      const text = [files, m.text].filter(Boolean).join(" ");
      return text ? [{ role: m.role, text }] : [];
    }
    if (m.status !== "done" || m.offTopic || !m.text) return [];
    if (m.kind === "answer") return [{ role: m.role, text: m.text }];
    const p = m.proposal;
    return [{ role: m.role, text: p ? `(Video proposal, ${p.status === "open" ? "waiting for the user to confirm" : p.status === "created" ? "video created" : "not created"}: ${p.summary})` : `(Video: ${m.text})` }];
  }).slice(-max);
}

/** The latest uploads in a chat whose originals are in this browser, within what one request can carry. */
async function recentFiles(messages: Message[]): Promise<File[]> {
  const ids = messages.flatMap((m) => m.attachments?.map((a) => a.materialId) ?? []).reverse().slice(0, 3);
  const out: File[] = [];
  let size = 0;
  for (const id of ids) {
    const f = await getSourceFile(id);
    if (!f || size + f.size > 15 * 1024 * 1024) continue;
    size += f.size;
    out.unshift(f);
  }
  return out;
}

/** Must match the prefix in app/api/chat/answer/route.ts. */
const OFF_TOPIC = "[[OFF_TOPIC]]";

function offTopicReply(opts: SendOpts): Partial<Message> {
  return { status: "done", kind: "answer", offTopic: true, opts, text: "I can help with anything you're teaching or studying. Ask me about a question, a topic or something you've shared here." };
}

/** "notes.pdf" or "3 files", for progress labels. */
const fileLabel = (files: { name: string }[]) => (files.length === 1 ? files[0].name : `${files.length} files`);

/** Streams a text answer grounded in what the chat has shared, discussed and made. */
async function answerTurn(tid: string, user: Message, botId: string, problems: Problem[], current: number, opts: SendOpts, fresh = false) {
  const thread = state.threads.find((t) => t.id === tid)!;
  const userIdx = thread.messages.findIndex((m) => m.id === user.id);
  const before = thread.messages.slice(0, userIdx);
  const history = chatHistory(before);
  const about = fresh ? undefined : problems[current];
  const files = await recentFiles(thread.messages.slice(0, userIdx + 1));
  // The originals go along on every follow-up, so say whether they are new or being looked at again.
  const stage = files.length ? `${user.attachments?.length ? "Reading" : "Looking back at"} ${fileLabel(files)}…` : "Thinking…";
  patchMessage(tid, botId, { kind: "answer", offTopic: undefined, text: "", stage, opts, problemIds: about && [about.id] });
  const request = JSON.stringify({ message: user.text, problems: problems.map((p) => ({ text: p.text, answer: p.answer, solution: p.solution })), current, ...videoContext(before), history, study: thread.study });
  let body: string | FormData = request;
  if (files.length) {
    body = new FormData();
    body.set("request", request);
    for (const f of files) body.append("file", f);
  }
  const res = await fetch("/api/chat/answer", { method: "POST", body, headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "I couldn't answer that right now.");
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let acc = "", last = 0;
  const shown = () => {
    const t = acc.trimStart();
    // Hide the off-topic marker, including while only part of it has arrived.
    return t.startsWith(OFF_TOPIC) ? t.slice(OFF_TOPIC.length).trimStart() : OFF_TOPIC.startsWith(t) ? "" : t;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    acc += dec.decode(value, { stream: true });
    if (Date.now() - last > 120) { last = Date.now(); patchMessage(tid, botId, { text: shown() }); }
  }
  const text = shown().trim();
  if (!text) throw new Error("I couldn't answer that right now.");
  if (acc.trimStart().startsWith(OFF_TOPIC)) return patchMessage(tid, botId, { ...offTopicReply(opts), text, stage: undefined });
  patchMessage(tid, botId, { status: "done", text, stage: undefined });
}

/** Close proposals still waiting in a chat: a newer one replaces them, so only one can be created at a time. */
function closeProposals(tid: string, exceptId: string) {
  patchThread(tid, (t) => ({ ...t, messages: t.messages.map((m) => (m.id !== exceptId && m.proposal?.status === "open" ? { ...m, proposal: { ...m.proposal, status: "dismissed" } } : m)) }));
}

/** Ask for a video plan based on the chat so far. `before` is the conversation the request follows. */
async function requestProposal(tid: string, message: string, before: Message[], opts: SendOpts, aboutId?: string, refine = true): Promise<{ proposal: VideoProposal; problemIds?: string[] }> {
  await waitForMaterials(before.flatMap((m) => m.attachments?.map((a) => a.materialId) ?? []), 60_000);
  const problems = threadProblems({ ...state.threads.find((t) => t.id === tid)!, messages: before });
  const currentId = aboutId ?? currentProblemId(before);
  const current = Math.max(0, problems.findIndex((p) => p.id === currentId));
  const videos = threadVideos(before);
  const open = refine ? before.filter((m) => m.proposal?.status === "open").at(-1)?.proposal : undefined;
  const base = videos.filter((v) => v.problemId === currentId).at(-1) ?? (before[0]?.problemIds?.includes(currentId ?? "") ? before[0].lessonVideo : undefined);
  // A change starts from the open proposal or the video being changed; a narrator picked in the composer still wins.
  const chosen = resolveNarrator(opts.narrator);
  const narrator = chosen !== resolveNarrator(state.settings.narrator) ? chosen : open?.narrator ?? base?.narrator ?? chosen;
  const settings = { length: open?.length ?? base?.length ?? opts.length, style: open?.style ?? base?.style ?? opts.style, examples: open?.examples ?? base?.examples ?? opts.examples ?? false, narrator: resolveNarrator(narrator) };
  const res = await fetch("/api/chat/propose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
    message, history: chatHistory(before), problems: problems.map((p) => ({ text: p.text, answer: p.answer, solution: p.solution })), current, ...videoContext(before), settings, study: state.threads.find((t) => t.id === tid)?.study,
    openProposal: open && { title: open.title, problem: open.problemId ? problems.findIndex((p) => p.id === open.problemId) + 1 || undefined : undefined, problemText: open.problemText, instructions: open.instructions, suggestions: open.suggestions.map(({ label, instruction, on }) => ({ label, instruction, on })) },
  }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "I couldn't plan that video right now.");
  const { problemIndex, ...draft } = data as ProposalDraft;
  const problemId = problemIndex === null ? undefined : problems[problemIndex]?.id;
  return {
    proposal: { ...draft, problemId, baseVideoId: problemId && videos.filter((v) => v.problemId === problemId).at(-1)?.id, status: "open" },
    problemIds: problemId ? [problemId] : undefined,
  };
}

/** Replies with a video the user can adjust before anything is made. */
async function proposeTurn(tid: string, user: Message, botId: string, opts: SendOpts, aboutId?: string) {
  const messages = state.threads.find((t) => t.id === tid)!.messages;
  patchMessage(tid, botId, { kind: "proposal", text: "Planning the video…", opts });
  const { proposal, problemIds } = await requestProposal(tid, user.text, messages.slice(0, messages.findIndex((m) => m.id === user.id)), opts, aboutId);
  closeProposals(tid, botId);
  patchMessage(tid, botId, { status: "done", text: proposal.summary, proposal, problemIds });
}

const suggesting = new Set<string>();
/** Writes what the user might ask next under the latest reply, and whether to offer a video of it. On failure the reply keeps an empty list and no offer, so it isn't asked for again. */
export async function suggestNext(tid: string, msgId: string) {
  const t = state.threads.find((x) => x.id === tid);
  if (!t || suggesting.has(msgId)) return;
  suggesting.add(msgId);
  let next: string[] = [], offerVideo = false;
  try {
    const problems = threadProblems(t), currentId = currentProblemId(t.messages);
    const res = await fetch("/api/chat/suggest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      problems: problems.map((p) => ({ text: p.text, answer: p.answer, solution: p.solution })), current: Math.max(0, problems.findIndex((p) => p.id === currentId)),
      ...videoContext(t.messages), history: chatHistory(t.messages), study: t.study,
    }) });
    if (res.ok) {
      const data = await res.json();
      next = data.suggestions ?? [];
      offerVideo = data.video === true;
    }
  } catch {} finally { suggesting.delete(msgId); }
  patchMessage(tid, msgId, { next, offerVideo });
}

/** "Make a video of this" on a text answer: offers a video of what was just discussed, under that answer. */
export async function videoFromAnswer(tid: string, msgId: string) {
  const t = state.threads.find((x) => x.id === tid);
  const i = t?.messages.findIndex((m) => m.id === msgId) ?? -1;
  const m = t?.messages[i];
  if (!t || !m || m.videoIds?.length || m.proposal?.status === "open") return;
  const opts = m.opts ?? { length: state.settings.length ?? "medium", style: state.settings.style ?? "intuitive", narrator: resolveNarrator(state.settings.narrator) };
  const { proposal } = await requestProposal(tid, "Make a video of your last answer, focused on the question I asked.", t.messages.slice(0, i + 1), opts, m.problemIds?.[0], false);
  closeProposals(tid, msgId);
  patchMessage(tid, msgId, { proposal });
}

export function updateProposal(tid: string, msgId: string, patch: Partial<VideoProposal>) {
  const p = state.threads.find((t) => t.id === tid)?.messages.find((m) => m.id === msgId)?.proposal;
  if (p?.status === "open") patchMessage(tid, msgId, { proposal: { ...p, ...patch } });
}

/** The user confirmed a proposal: start the video. An idea that only came up in conversation becomes a problem first. */
export function createFromProposal(tid: string, msgId: string) {
  const p = state.threads.find((t) => t.id === tid)?.messages.find((m) => m.id === msgId)?.proposal;
  if (p?.status !== "open") return;
  let problemId = p.problemId && state.problems.some((x) => x.id === p.problemId) ? p.problemId : undefined;
  if (!problemId) {
    if (!p.problemText) throw new Error("The question for this video was deleted. Ask for the video again.");
    const materialId = uid(), text = normalizeProblemText(p.problemText);
    problemId = uid();
    const problem: Problem = { id: problemId, materialId, text, tags: inferTags(text) };
    putSourceFile(materialId, new File([text], "pasted.txt", { type: "text/plain" }));
    set((s) => ({ ...s, problems: [...s.problems, problem], materials: [{ id: materialId, name: p.title, kind: "text", pasted: true, createdAt: Date.now(), status: "ready", problemIds: [problem.id] }, ...s.materials] }));
  }
  if (state.settings.notifications) void requestNotifications();
  const vid = createVideo(problemId, p.length, p.style, p.narrator, proposalInstructions(p) || undefined, p.examples);
  patchMessage(tid, msgId, { videoIds: [vid], problemIds: [problemId], proposal: { ...p, problemId, status: "created" } });
}

/** Switch a chat between replying in text and making videos. Nothing already in the chat changes. */
export function setThreadMode(id: string, mode: ExplainMode) { patchThread(id, (t) => ({ ...t, mode })); }

async function routeIntent(text: string, problems: Problem[]): Promise<Intent> {
  try {
    const res = await fetch("/api/intent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, problems: problems.map((p) => p.text) }) });
    if (res.ok) return await res.json();
  } catch {}
  return localIntent(text, problems.length);
}

const LENGTH_WORD = { short: "quick", medium: "standard", deep: "in-depth" } as const;

function describe(videos: number, length: Video["length"], style: Video["style"], narrator: string, examples?: boolean) {
  const who = presetById(narrator)?.label ?? "your voice";
  return `${videos > 1 ? `Making ${videos} videos` : "Making your video"}: ${LENGTH_WORD[length]}, ${style === "eli5" ? "explained like you're 5" : style}${examples && style !== "eli5" ? ", with examples" : ""}, narrated by ${who}.`;
}

/** Readable one-line chat title from a problem's text: LaTeX turned into plain symbols, cut at a word. */
const SYM: Record<string, string> = { pi: "π", theta: "θ", alpha: "α", beta: "β", gamma: "γ", lambda: "λ", mu: "μ", omega: "ω", sigma: "σ", Delta: "Δ", infty: "∞", cdot: "·", times: "×", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", pm: "±", to: "→", rightarrow: "→", int: "∫", sum: "Σ", sqrt: "√", circ: "°" };
const SUP: Record<string, string> = Object.fromEntries([..."0123456789+-=()nix"].map((c, i) => [c, "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱˣ"[i]]));
const SUB: Record<string, string> = Object.fromEntries([..."0123456789+-=()aeinrx"].map((c, i) => [c, "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑᵢₙᵣₓ"[i]]));
/** Turn x^2, a_{n-1} into x², aₙ₋₁; scripts with no Unicode form fall back to ^(..)/_(..). */
export function scripts(t: string): string {
  return t.replace(/([\^_])\{([^{}]*)\}|([\^_])([A-Za-z0-9+\-])/g, (_m, a, body, b, ch) => {
    const op = a ?? b, s = body ?? ch, map = op === "^" ? SUP : SUB;
    const out = [...s.replace(/\s+/g, "")].map((c) => map[c]);
    return out.every(Boolean) ? out.join("") : s.length > 1 ? `${op}(${s})` : `${op}${s}`;
  });
}
export function problemTitle(text: string, max = 48): string {
  let t = text
    .replace(/\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2")
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√$1")
    .replace(/\\(?:begin|end)\s*\{[^{}]*\}/g, " ")
    .replace(/\\(?:left|right|displaystyle|,|;|!|quad)/g, "")
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\([a-zA-Z]+)/g, (_, w: string) => SYM[w] ?? ` ${w} `)
    .replace(/\s+/g, " ");
  t = scripts(t).replace(/[${}]/g, "").replace(/\s+/g, " ").trim();
  if (t.length > max) t = t.slice(0, max).replace(/[\s,;:.]+\S*$/, "") + "…";
  return t || "New chat";
}
const looksLikeFile = (t: string) => /\.(png|jpe?g|webp|gif|heic|pdf|txt|docx?)$/i.test(t) || /^Screenshot from /.test(t) || t === "New chat";
/** Chats started from a file alone are named after the file; rename them after the problem once it's known. */
function nameThread(tid: string, problemIds: string[]) {
  const t = state.threads.find((x) => x.id === tid);
  const p = state.problems.find((x) => x.id === problemIds[0]);
  if (!t || !p || !looksLikeFile(t.title)) return;
  const title = problemTitle(p.text) + (problemIds.length > 1 ? ` (+${problemIds.length - 1} more)` : "");
  patchThread(tid, (x) => ({ ...x, title }));
}

/** Sends a chat message, then replies in text, offers a video or starts one, whichever it asks for. Returns the thread id. */
/** `title` names a new chat (e.g. the syllabus topic); otherwise it comes from the question or the first file. */
export function sendMessage(threadId: string | null, text: string, files: File[], opts: SendOpts, title?: string, study?: ThreadStudy): string {
  const tid = threadId ?? uid();
  const attachments: Attachment[] = files.map((f) => ({ name: f.name, kind: guessKind(f.name), materialId: uploadMaterial(f) }));
  const user: Message = { id: uid(), role: "user", text, createdAt: Date.now(), attachments };
  const bot: Message = { id: uid(), role: "assistant", text: files.length ? `Reading ${fileLabel(files)}…` : "Thinking…", createdAt: Date.now(), status: "thinking", opts };
  if (threadId) patchThread(tid, (t) => ({ ...t, ...(opts.mode && { mode: opts.mode }), ...(study && { study }), messages: [...t.messages, user, bot] }));
  else {
    const name = title?.trim() || (text.trim() ? problemTitle(text, 60) : files[0]?.name) || "New chat";
    set((s) => ({ ...s, threads: [{ id: tid, title: name, createdAt: Date.now(), mode: opts.mode, ...(study && { study }), messages: [user, bot] }, ...s.threads] }));
  }
  // Depth and style carry over from the last request; the narrator is a per-video override of the default set on /voice.
  updateSettings({ length: opts.length, style: opts.style, examples: opts.examples ?? false });
  void runTurn(tid, user, bot.id, opts);
  return tid;
}

/** "Try again" on a failed (or interrupted) assistant turn: retries failed attachments, then re-runs routing. */
export function retryTurn(tid: string, botId: string) {
  const t = state.threads.find((x) => x.id === tid);
  const i = t?.messages.findIndex((m) => m.id === botId) ?? -1;
  const user = i > 0 ? t!.messages[i - 1] : undefined;
  const bot = t?.messages[i];
  if (!user || user.role !== "user" || !bot) return;
  const opts = bot.opts ?? { length: state.settings.length ?? "medium", style: state.settings.style ?? "intuitive", narrator: resolveNarrator(state.settings.narrator) };
  patchMessage(tid, botId, { status: "thinking", text: "Trying again…", problemIds: undefined, kind: undefined, offTopic: undefined, proposal: undefined });
  void (async () => {
    for (const a of user.attachments ?? []) {
      const m = state.materials.find((x) => x.id === a.materialId);
      if (m?.status === "failed") await runExtraction(a.materialId);
    }
    await runTurn(tid, user, botId, opts);
  })();
}

async function runTurn(tid: string, user: Message, botId: string, opts: SendOpts) {
  const bot = { id: botId };
  const attachments = user.attachments ?? [];
  const text = user.text;
    try {
      const thread = state.threads.find((t) => t.id === tid)!;
      const materialIds = attachments.map((a) => a.materialId);
      const userIdx = thread.messages.findIndex((m) => m.id === user.id);
      const before = thread.messages.slice(0, userIdx);
      const mode = opts.mode ?? "video";
      const sheet = threadProblems(thread, userIdx);
      const current = Math.max(0, sheet.findIndex((p) => p.id === currentProblemId(before)));
      // Files alone, and syllabus topics, don't say what they want: the mode decides.
      const routed = !!text && !opts.studyText;
      if (routed) patchMessage(tid, bot.id, { text: "Reading your message…" });
      const route: Route = routed
        ? await routeMessage(text, sheet, current, chatHistory(before, 4), mode, !!before[0]?.lessonVideo || threadVideos(before).length > 0)
        : { about: "new", want: "auto", pick: [] };
      const resolved = resolveAction(route, mode, attachments.length > 0);
      // On a Study topic, a video request is about that topic: offer one to confirm instead of reading the message as a pasted question.
      const forVideo = resolved === "extract" || (mode === "video" && route.want === "auto" && resolved === "answer");
      const action = forVideo && thread.study && !attachments.length && text ? "propose" : resolved;
      const named = route.about === "listed" ? route.pick[0] : undefined;
      if (action === "redirect") return patchMessage(tid, bot.id, offTopicReply(opts));
      if (action === "answer") {
        await answerTurn(tid, user, bot.id, sheet, named ?? current, opts, attachments.length > 0 || route.about === "new");
        // Chats started from a file take the question's name once it has been read.
        if (materialIds.length) void waitForMaterials(materialIds).then(() => nameThread(tid, state.problems.filter((p) => materialIds.includes(p.materialId)).map((p) => p.id)));
        return;
      }
      if (action === "propose") return await proposeTurn(tid, user, bot.id, opts, named === undefined ? undefined : sheet[named]?.id);
      if (action === "extract" && !materialIds.length) {
        // On a retry, reuse the question material the first attempt made instead of adding a copy.
        const name = text.slice(0, 60) || "Question";
        const earlier = state.materials.find((m) => m.pasted && m.name === name && m.studyText === opts.studyText && m.createdAt >= user.createdAt && m.status !== "failed");
        materialIds.push(earlier?.id ?? addTextMaterial(name, text, opts.studyText));
      }
      if (materialIds.length) patchMessage(tid, bot.id, { text: attachments.length ? `Reading ${fileLabel(attachments)}…` : "Reading the question…" });
      await waitForMaterials(materialIds);
      const unavailable = materialIds.map((id) => state.materials.find((m) => m.id === id)).filter((m) => !m || m.status !== "ready");
      if (unavailable.length) {
        const details = unavailable.map((m) => m ? m.name + " — " + (m.error || "extraction did not finish") : "Material unavailable").join("\n");
        return patchMessage(tid, bot.id, { status: "failed", text: "I couldn't read everything you attached. Tap Try again, or open the file to fix it.\n" + details });
      }
      const pool = materialIds.length ? materialIds.flatMap((id) => state.problems.filter((p) => p.materialId === id)) : sheet;
      if (!pool.length) {
        const err = materialIds.map((id) => state.materials.find((m) => m.id === id)?.error).find(Boolean);
        return patchMessage(tid, bot.id, { status: "failed", text: err ?? "I couldn't find any problems there. Try a clearer photo, a PDF, or paste the question." });
      }
      // Earlier video requests carry over ("now do Q5" keeps "show every step"); questions answered in text don't.
      const prior = before.filter((m, i, all) => m.role === "user" && m.text && !all[i + 1]?.kind).map((m) => m.text).slice(-2);
      nameThread(tid, pool.map((p) => p.id));
      patchMessage(tid, bot.id, { text: `Found ${pool.length} problem${pool.length === 1 ? "" : "s"}. Working out what you need…` });
      const intent = await routeIntent(prior.length ? `Earlier: ${prior.join(" / ")}\nNow: ${text}` : text, pool);
      const length = intent.length ?? opts.length;
      const style = intent.style ?? opts.style;
      const examples = intent.examples ?? opts.examples ?? false;
      const final = { ...opts, length, style, examples };
      const pick = action === "switch" && route.pick.length ? route.pick : intent.pick;
      if (materialIds.length || !pick.length) {
        return patchMessage(tid, bot.id, { status: "pick", problemIds: pool.map((p) => p.id), opts: final, instructions: intent.instructions,
          text: materialIds.length ? "Review the extracted questions and answers, then choose which to explain." : intent.reply || `I found ${pool.length} problems. Which one should I explain?` });
      }
      const picked = pick.map((i) => pool[i]).filter(Boolean);
      const t0 = state.threads.find((t) => t.id === tid);
      if (t0 && / \(\+\d+ more\)$/.test(t0.title)) patchThread(tid, (x) => ({ ...x, title: "New chat" }));
      nameThread(tid, picked.map((p) => p.id));
      const videoIds = picked.map((p) => createVideo(p.id, length, style, resolveNarrator(opts.narrator), intent.instructions || undefined, examples));
      if (state.settings.notifications) void requestNotifications();
      patchMessage(tid, bot.id, { status: "done", problemIds: picked.map((p) => p.id), videoIds, opts: final, instructions: intent.instructions,
        text: (intent.reply || describe(videoIds.length, length, style, opts.narrator, examples))
          + (canRender(state.caps, opts.narrator) ? "" : resolveNarrator(opts.narrator) === "clone" && state.voice.status !== "ready"
            ? "\n\nPreview only: set up your voice (Voice in the sidebar) or pick a preset narrator to get a real MP4."
            : "\n\nPreview only: the render service isn't available right now.") });
    } catch (e) {
      patchMessage(tid, bot.id, { status: "failed", text: e instanceof Error ? e.message : "Something went wrong." });
    }
}

/** The user picked a problem from an assistant "which one?" message. */
export function pickProblem(threadId: string, msgId: string, problemId: string) {
  const m = state.threads.find((t) => t.id === threadId)?.messages.find((x) => x.id === msgId);
  if (!m?.opts) return;
  if (m.videoIds?.some((id) => state.videos.some((v) => v.id === id && v.problemId === problemId && v.status !== "failed"))) return;
  const th = state.threads.find((t) => t.id === threadId);
  if (th && / \(\+\d+ more\)$/.test(th.title)) patchThread(threadId, (x) => ({ ...x, title: "New chat" }));
  nameThread(threadId, [problemId]);
  if (state.settings.notifications) void requestNotifications();
  const vid = createVideo(problemId, m.opts.length, m.opts.style, m.opts.narrator, m.instructions || undefined, m.opts.examples);
  patchMessage(threadId, msgId, { videoIds: [...(m.videoIds ?? []), vid] });
}

/** Hide a pending storyboard from chat and Home while keeping its draft available in the library. */
export function dismissStoryboard(threadId: string, msgId: string, videoId: string) {
  const draft = state.videos.find((v) => v.id === videoId);
  const message = state.threads.find((t) => t.id === threadId)?.messages.find((m) => m.id === msgId);
  if (draft?.stage !== "review" || draft.status !== "running" || !message?.videoIds?.includes(videoId)) return;
  set((s) => ({
    ...s,
    videos: s.videos.map((v) => v.id === videoId ? { ...v, storyboardDismissed: true } : v),
    threads: s.threads.map((t) => t.id === threadId ? {
      ...t,
      messages: t.messages.map((m) => m.id === msgId ? { ...m, videoIds: m.videoIds?.filter((id) => id !== videoId) } : m),
    } : t),
  }));
}

export function deleteThread(id: string) {
  set((s) => ({ ...s, threads: s.threads.filter((t) => t.id !== id) }));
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
  review: 0, understanding: 4, planning: 6, script: 6, voicing: 8, animating: 0, finalizing: 5,
};
const SCENE_SECS = 4;

function makeScenes(p: Problem, length: Video["length"]): Scene[] {
  const titles = ["The question", "Building intuition", "A picture of it", "The key step", "Working it out", "Checking the answer", "Why it matters"];
  const n = length === "short" ? 4 : length === "medium" ? 6 : 7;
  const plain = stripMath(p.text, "this").slice(0, 80);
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

/** A video started from a material page shows up in chat: in the chat that uploaded the material, else a new one. */
export function linkVideoToChat(videoId: string, problemId: string): string {
  const p = state.problems.find((x) => x.id === problemId);
  const material = state.materials.find((m) => m.id === p?.materialId);
  const v = state.videos.find((x) => x.id === videoId);
  const msg: Message = {
    id: uid(), role: "assistant", createdAt: Date.now(), status: "done", problemIds: [problemId], videoIds: [videoId],
    text: v ? describe(1, v.length, v.style, v.narrator ?? DEFAULT_PRESET, v.examples) + (material && material.id !== "restored" ? ` From ${material.name}.` : "") : "Making your video.",
  };
  const owner = state.threads.find((t) => t.messages.some((m) => m.attachments?.some((a) => a.materialId === p?.materialId) || m.problemIds?.includes(problemId)));
  if (owner) { patchThread(owner.id, (t) => ({ ...t, messages: [...t.messages, msg] })); return owner.id; }
  const tid = uid();
  set((s) => ({ ...s, threads: [{ id: tid, title: p ? problemTitle(p.text) : "New chat", createdAt: Date.now(), messages: [msg] }, ...s.threads] }));
  return tid;
}

const pendingVideoRequests = new Set<string>();
const missingVideoPolls = new Map<string, number>();
const MISSING_VIDEO_POLL_LIMIT = 3;

export function createVideo(problemId: string, length: Video["length"], style: Video["style"], narrator = state.settings.narrator, instructions?: string, examples?: boolean): string {
  examples = examples || undefined;
  narrator = resolveNarrator(narrator);
  const p = state.problems.find((x) => x.id === problemId);
  if (!p) throw new Error("Problem not found");
  const id = uid();
  const scenes = makeScenes(p, length);
  const total = Object.values(STAGE_SECS).reduce((a, b) => a + b, 0) + scenes.length * SCENE_SECS;
  const title = stripMath(p.text, "…").replace(/\s+/g, " ").slice(0, 60);
  // Students never get the offline placeholder video: the server makes it, or says why it can't.
  const server = inStudentApp() || canRender(state.caps, narrator);
  const v: Video = server
    ? { id, problemId, title, createdAt: Date.now(), status: "running", stage: "planning", subStatus: "Choosing visuals and pacing", length, style, scenes, startedAt: Date.now(), etaSeconds: 60 + scenes.length * 50, mode: "server", narrator, instructions, examples }
    : { id, problemId, title, createdAt: Date.now(), status: "running", stage: "understanding", length, style, scenes, startedAt: Date.now(), etaSeconds: total, narrator, instructions, examples };
  if (server) pendingVideoRequests.add(id);
  set((s) => ({ ...s, videos: [v, ...s.videos] }));
  if (server) void startServerVideo(id, p, length, style, narrator, instructions, examples);
  else void writeScript(id, p, length, style, narrator, instructions, examples);
  return id;
}

function patchVideo(id: string, patch: Partial<Video>) {
  set((s) => ({ ...s, videos: s.videos.map((v) => (v.id === id ? { ...v, ...patch } : v)) }));
}

async function startServerVideo(id: string, p: Problem, length: Video["length"], style: Video["style"], narrator: string, instructions?: string, examples?: boolean) {
  try {
    const studyText = state.materials.find((m) => m.id === p.materialId)?.studyText;
    const request = { id, review: state.settings.checkScript === true && !inStudentApp(), problem: p.text, studyText, answer: p.answer, solution: p.solution, length, style, examples, narrator, instructions };
    const source = p.figures?.length ? await getSourceFile(p.materialId) : undefined;
    let body: string | FormData = JSON.stringify(request);
    if (source && figureSourceKind(source)) {
      body = new FormData();
      body.set("request", JSON.stringify({ ...request, figures: p.figures }));
      body.set("source", source);
    }
    const res = await fetch("/api/videos", {
      method: "POST", body,
      headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Couldn't start the video (${res.status})`);
  } catch (e) {
    patchVideo(id, { status: "failed", error: e instanceof Error ? e.message : String(e) });
  } finally {
    pendingVideoRequests.delete(id);
  }
}

type ServerVideo = { status: Video["status"]; stage: VideoStage; subStatus?: string; error?: string; title?: string; url?: string; scenes?: Scene[]; verificationIssue?: string; cost?: Video["cost"] };

/** Stands in for WS /videos/:id/events: polls every running server video, wherever the user is in the app. */
async function pollServerVideos() {
  const running = state.videos.filter((v) => v.mode === "server" && (v.status === "running" || v.status === "queued"));
  await Promise.all(running.map(async (v) => {
    // The creation request can still be uploading the source. Also avoid overlapping status checks.
    if (pendingVideoRequests.has(v.id)) return;
    pendingVideoRequests.add(v.id);
    try {
      const res = await fetch(`/api/videos/${v.id}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      const d: ServerVideo | null = res.ok ? await res.json() : null;
      const prev = state.videos.find((x) => x.id === v.id);
      if (!prev || prev.startedAt !== v.startedAt || (prev.status !== "running" && prev.status !== "queued")) {
        missingVideoPolls.delete(v.id);
        return;
      }
      if (res.status === 404) {
        const misses = (missingVideoPolls.get(v.id) ?? 0) + 1;
        if (misses < MISSING_VIDEO_POLL_LIMIT) {
          missingVideoPolls.set(v.id, misses);
          return;
        }
        missingVideoPolls.delete(v.id);
        patchVideo(v.id, { status: "failed", error: "This video job couldn't be found on the server." });
        return;
      }
      missingVideoPolls.delete(v.id);
      if (!d) return;
      patchVideo(v.id, {
        status: d.status, stage: d.stage, subStatus: d.subStatus, error: d.error, url: d.url, cost: d.cost, verificationIssue: d.verificationIssue,
        ...(d.title ? { title: d.title } : {}),
        ...(d.scenes?.length ? { scenes: d.scenes } : {}),
      });
      // The one time we interrupt: the video can't go on without the teacher.
      if (d.status === "running" && d.stage === "review" && prev.stage !== "review") {
        const title = d.verificationIssue ? "Can you check the answer?" : "Your script is ready to check";
        notify(title, d.title || v.title, workspacePath(`/videos/${v.id}`));
        // In its own chat the script is already on screen.
        if (!state.threads.some((t) => location.pathname === workspacePath(`/chat/${t.id}`) && t.messages.some((m) => m.videoIds?.includes(v.id))) && location.pathname !== workspacePath(`/videos/${v.id}`)) {
          showBloom({ kind: "update", title, detail: d.title || v.title, href: workspacePath(`/videos/${v.id}`), action: "Open", videoIds: [v.id] });
        }
      }
      if (d.status === "done") notify("Your video is ready", d.title || v.title, workspacePath(`/videos/${v.id}`));
      if (d.status === "failed") notify("A video hit a problem", d.error || v.title, workspacePath(`/videos/${v.id}`));
      if ((d.status === "done" || d.status === "failed") && location.pathname !== workspacePath(`/videos/${v.id}`)) {
        showBloom(d.status === "done"
          ? { kind: "ready", title: `${d.title || v.title} is ready`, detail: "Video", href: workspacePath(`/videos/${v.id}`), videoIds: [v.id] }
          : { kind: "failed", title: `“${d.title || v.title}” stopped`, detail: d.error || "Open it to try again.", href: workspacePath(`/videos/${v.id}`), videoIds: [v.id] });
      }
    } catch {
      missingVideoPolls.delete(v.id);
      // Server briefly unavailable: try again next tick.
    } finally {
      pendingVideoRequests.delete(v.id);
    }
  }));
}

/** Reconciles saved video statuses and restores jobs that are missing from browser storage. */
async function restoreServerVideos() {
  try {
    const res = await fetch("/api/videos", { cache: "no-store" });
    if (!res.ok) return;
    const { videos } = (await res.json()) as { videos: (ServerVideo & { id: string; problem: string; answer?: string; solution?: string; length?: string; style?: string; examples?: boolean; narrator?: string; instructions?: string; createdAt: number })[] };
    const remoteById = new Map(videos.map((video) => [video.id, video]));
    const reconcile = (local: Video): Video => {
      const remote = remoteById.get(local.id);
      if (!remote || local.mode !== "server") return local;
      return {
        ...local, status: remote.status, stage: remote.stage, subStatus: remote.subStatus,
        url: remote.url, error: remote.error, verificationIssue: remote.verificationIssue, cost: remote.cost,
        title: remote.title || local.title, scenes: remote.scenes?.length ? remote.scenes : local.scenes,
      };
    };
    const missing = videos.filter((sv) => !state.videos.some((v) => v.id === sv.id));
    if (!missing.length) {
      if (remoteById.size) set((s) => ({ ...s, videos: s.videos.map(reconcile) }));
      return;
    }
    const RESTORED = "restored";
    const problems: Problem[] = [];
    const restored: Video[] = missing.map((sv) => {
      let p = state.problems.find((x) => x.text === sv.problem) ?? problems.find((x) => x.text === sv.problem);
      if (!p) { p = { id: uid(), materialId: RESTORED, text: sv.problem, answer: sv.answer, solution: sv.solution, tags: inferTags(sv.problem) }; problems.push(p); }
      return {
        id: sv.id, problemId: p.id, title: sv.title || stripMath(sv.problem, "…").slice(0, 60), createdAt: sv.createdAt,
        status: sv.status, stage: sv.stage, verificationIssue: sv.verificationIssue, subStatus: sv.subStatus, error: sv.error, url: sv.url, cost: sv.cost,
        length: (sv.length as Video["length"]) || "medium", style: (sv.style as Video["style"]) || "intuitive", examples: sv.examples,
        scenes: sv.scenes ?? [], startedAt: sv.createdAt, etaSeconds: 0, mode: "server", narrator: sv.narrator, instructions: sv.instructions,
      };
    });
    set((s) => {
      const hasMat = s.materials.some((m) => m.id === RESTORED);
      const allProblems = [...s.problems, ...problems];
      const mat: Material = { id: RESTORED, name: "Restored from earlier sessions", kind: "text", createdAt: Math.min(...restored.map((v) => v.createdAt)), status: "ready", problemIds: allProblems.filter((p) => p.materialId === RESTORED).map((p) => p.id) };
      return {
        ...s,
        problems: allProblems,
        materials: hasMat ? s.materials.map((m) => (m.id === RESTORED ? mat : m)) : [...s.materials, mat],
        videos: [...s.videos.map(reconcile), ...restored].sort((a, b) => b.createdAt - a.createdAt),
      };
    });
  } catch { /* server unavailable: nothing to restore */ }
}

/** Pull one server video's latest state into the local store without a toast (e.g. an admin resumed it, or it finished while away). */
export async function syncServerVideo(id: string) {
  const local = state.videos.find((v) => v.id === id);
  if (!local || local.mode !== "server") return;
  try {
    const res = await fetch(`/api/videos/${id}`, { cache: "no-store" });
    if (!res.ok) return;
    const d: ServerVideo = await res.json();
    patchVideo(id, {
      status: d.status, stage: d.stage, subStatus: d.subStatus, error: d.error, url: d.url, cost: d.cost, verificationIssue: d.verificationIssue,
      ...(d.title ? { title: d.title } : {}),
      ...(d.scenes?.length ? { scenes: d.scenes } : {}),
    });
  } catch {}
}

/** One-off refresh of a finished server video (cost lines get their final prices a few seconds after rendering). */
export async function refreshVideoCost(id: string) {
  try {
    const res = await fetch(`/api/videos/${id}`, { cache: "no-store" });
    if (!res.ok) return;
    const d: ServerVideo = await res.json();
    if (d.cost) patchVideo(id, { cost: d.cost });
  } catch {}
}

function notify(title: string, body: string, href: string) {
  if (!state.settings.notifications || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible" && location.pathname === href) return;
  const n = new Notification(title, { body, icon: "/favicon.ico" });
  n.onclick = () => { window.focus(); location.href = href; };
}

export async function requestNotifications() {
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "default") await Notification.requestPermission();
  return Notification.permission === "granted";
}

let syncing = false;
/** Called once from AppShell: refresh capabilities and keep server videos in sync. */
export function startSync() {
  if (syncing || typeof window === "undefined") return;
  syncing = true;
  load();
  void refreshCaps();
  void whenReady.then(restoreServerVideos).then(() => pollServerVideos());
  setInterval(() => { void pollServerVideos(); }, 2000);
  // Paused jobs aren't polled; a video resumed in another tab or device catches up when this tab is focused.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void restoreServerVideos(); });
}

/** POST /api/script: replaces the placeholder plan with the LLM's title and narration. Keeps placeholders if no key. */
async function writeScript(id: string, p: Problem, length: Video["length"], style: Video["style"], narrator: string, instructions?: string, examples?: boolean) {
  try {
    const res = await fetch("/api/script", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ problem: p.text, answer: p.answer, solution: p.solution, length, style, examples, instructions, language: presetById(narrator)?.language ?? "en" }) });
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
    console.warn("[xplAIn] script generation failed, keeping placeholder script:", e);
    patchVideo(id, { notice: "We couldn't write a script for this one, so the narration is a placeholder." });
  }
}

/** Derive live pipeline state from elapsed time (stands in for WS /videos/:id/events). */
export function liveVideo(v: Video, now: number): Video {
  if (v.mode === "server" || v.status === "done" || v.status === "failed") return v;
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
        sub = { understanding: "Reading the problem and your notes", planning: "Choosing visuals and pacing", script: "Finding the right words", voicing: "Recording the narration", finalizing: "Adding captions and stitching scenes" }[k as string] ?? "";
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

export async function regenerateScene(videoId: string, idx: number, instructions?: string) {
  const target = state.videos.find((v) => v.id === videoId);
  if (target?.mode === "server") {
    const res = await fetch(`/api/videos/${videoId}/regenerate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idx, instructions }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't regenerate that scene");
    patchVideo(videoId, { status: "running", stage: "animating", subStatus: "Restarting the renderer", error: undefined, startedAt: Date.now(), etaSeconds: 60,
      scenes: target.scenes.map((s) => (s.idx === idx ? { ...s, status: "pending" } : s)) });
    return;
  }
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

export async function retryVideo(id: string) {
  const res = await fetch(`/api/videos/${id}/retry`, { method: "POST" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't retry");
  missingVideoPolls.delete(id);
  patchVideo(id, { status: "running", error: undefined, subStatus: "Resuming", startedAt: Date.now() });
}

/** The teacher has checked the script: carry on making the video. `scenes` only when they changed something. */
export async function approveScript(id: string, scenes?: Pick<Scene, "title" | "visual" | "narration">[]) {
  const res = await fetch(`/api/videos/${id}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(scenes ? { scenes } : {}) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't start the video. Try again.");
  // The wait starts now, not when the script was first asked for.
  const count = scenes?.length ?? state.videos.find((v) => v.id === id)?.scenes.length ?? 0;
  patchVideo(id, { startedAt: Date.now(), etaSeconds: 30 + count * 45 });
}

export async function pauseVideo(id: string) {
  const res = await fetch(`/api/videos/${id}/pause`, { method: "POST" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't pause");
  missingVideoPolls.delete(id);
  patchVideo(id, { status: "paused", subStatus: "Paused" });
}

async function deleteResource(path: string) {
  const res = await fetch(path, { method: "DELETE" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Deletion failed. Please try again.");
}

export async function deleteVideo(id: string) {
  const v = state.videos.find((x) => x.id === id);
  if (v?.mode === "server") await deleteResource(`/api/videos/${id}`);
  missingVideoPolls.delete(id);
  set((s) => ({ ...s, videos: s.videos.filter((x) => x.id !== id) }));
  try { localStorage.removeItem(`tutor-history:${id}`); } catch {}
}

/** Leftover pre-migration tutor transcripts in localStorage (server copies are removed by DELETE /api/state). */
function clearTutorHistory() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("tutor-history:")) localStorage.removeItem(k);
  } catch {}
}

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
export const CONSENT_TEXT = "I'm creating a copy of my own voice for xplAIn, and I agree to its use for my videos.";

export function setConsent() { set((s) => ({ ...s, voice: { ...s.voice, consent: true, status: "enrolling", source: "clips" } })); }

export type ClipQC = { ok: true } | { ok: false; reason: string };

/** POST /api/voice/clips. Quick client checks first, then the server stores the take and checks its level. */
export async function submitClip(promptId: string, blob: Blob | null, durationMs: number, peak: number): Promise<ClipQC> {
  if (durationMs < 1200) return { ok: false, reason: "That was a bit short. Try reading the whole sentence." };
  if (!blob?.size) return { ok: false, reason: "No audio was captured. Allow microphone access, then record again." };
  if (peak < 0.02) return { ok: false, reason: "Too quiet. Move closer." };
  if (peak > 0.98) return { ok: false, reason: "That clipped a little. Try a touch softer?" };
  if (blob && state.caps?.ffmpeg) {
    try {
      const fd = new FormData();
      fd.append("promptId", promptId);
      fd.append("file", blob, `${promptId}.webm`);
      const res = await fetch("/api/voice/clips", { method: "POST", body: fd });
      const d = await res.json();
      if (!d.ok) return { ok: false, reason: d.reason || "Let's try that one again." };
    } catch {
      return { ok: false, reason: "We couldn't save that take. Check the app is still running and try again." };
    }
  } else {
    return { ok: false, reason: "Recording needs the local voice service with ffmpeg. Check the service and retry." };
  }
  if (promptId !== "consent") set((s) => ({ ...s, voice: { ...s.voice, clipsDone: Array.from(new Set([...s.voice.clipsDone, promptId])) } }));
  return { ok: true };
}

/** POST /api/voice/upload: an existing recording of the user's own voice, instead of reading prompts. */
export async function uploadVoiceFile(file: File): Promise<{ ok: true; duration: number } | { ok: false; reason: string }> {
  if (!state.caps?.ffmpeg) return { ok: false, reason: "Uploading needs the local server with ffmpeg installed. Record with push-to-talk instead." };
  const fd = new FormData();
  fd.append("file", file);
  fd.append("attest", "yes");
  try {
    const res = await fetch("/api/voice/upload", { method: "POST", body: fd });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, reason: d.error || `Upload failed (${res.status})` };
    set((s) => ({ ...s, voice: { ...s.voice, consent: true, status: "enrolling", source: "upload" } }));
    return { ok: true, duration: d.duration };
  } catch {
    return { ok: false, reason: "Upload failed. Check the app is still running." };
  }
}

/** POST /api/voice/clone: builds the reference clip and a cloned preview sample. */
export async function cloneVoice(): Promise<{ ok: boolean; reason?: string; previewError?: string }> {
  const source = state.voice.source ?? "clips";
  if (!state.caps?.ffmpeg) {
    return { ok: false, reason: "The voice service needs ffmpeg before it can build your voice." };
  }
  try {
    const res = await fetch("/api/voice/clone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, reason: d.error || `Couldn't build your voice (${res.status})` };
    set((s) => ({ ...s, voice: { ...s.voice, status: "ready", hasPreview: !!d.preview, previewVersion: Date.now() } }));
    void refreshCaps();
    return { ok: true, previewError: d.previewError };
  } catch {
    return { ok: false, reason: "Couldn't reach the server. Is the app still running?" };
  }
}

export async function resetVoice() {
  await deleteResource("/api/voice");
  void refreshCaps();
  set((s) => ({ ...s, voice: { status: "none", consent: false, clipsDone: [] } }));
}

/* ---------------- Settings ---------------- */
export function updateSettings(p: Partial<Settings>) { set((s) => ({ ...s, settings: { ...s.settings, ...p } })); }

export async function deleteAllData() {
  deleting = true;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
  try {
    await saving;
    await deleteResource("/api/state");
    base = null;
    dirtyServer = false;
    clearSourceFiles();
    clearTutorHistory();
    // Keep the current colour theme.
    state = { ...initial, settings: { ...initial.settings, theme: state.settings.theme }, caps: state.caps && { ...state.caps, voice: false } };
    await idbPut(cached(snapshot(), false));
    try { localStorage.removeItem(KEY); } catch {}
    emit();
  } finally { deleting = false; }
}
