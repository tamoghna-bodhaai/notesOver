/**
 * Video jobs: one render_jobs row per (user, video). Web routes change state and enqueue work; the worker
 * service (worker/index.ts) runs planning and rendering and writes progress back to the row.
 * Every (re)start gets a new `attempt`; results from an older attempt are discarded.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema, withLock } from "./db";
import { verifyScript, type LessonExample, type Script } from "./script";
import { enqueue, publishProgress, queuedJobState, signalCancel } from "./queue";
import * as storage from "./storage";
import { DEFAULT_PRESET, presetById } from "../presets";
import { canCloneVoice } from "./auth";
import { releaseVideos } from "./usage";
import { PRESET_TTS_MODEL } from "./tts";
import type { Usage } from "./openrouter";
import type { Solution } from "./solver";
import type { ScriptSource } from "./sourcePrompt";
import type { FigureSourceKind, ProblemFigure } from "../problem-figures";

export type JobRequest = { problem: string; studyText?: string | null; answer?: string; solution?: string; length: string; style: string; /** Example scenes woven in; lessonExamples are the explainer's attached worked examples to use for them. */ examples?: boolean; lessonExamples?: LessonExample[]; narrator?: string; instructions?: string; /** Who the video is for, e.g. "a CBSE Class 10 student". Set by the server from the profile. */ audience?: string; /** The teacher asked to check the script before anything is made. */ review?: boolean; /** Stop for the user, instead of failing, when the answer can't be confirmed. */ askIfUnsure?: boolean; presolved?: Solution; /** The lesson's material for this item, as it was when the video was started. Only lesson batches set it. */ source?: ScriptSource; introFigures?: { kind: FigureSourceKind; crops: ProblemFigure[] } };
/** A student's board and class, for pitching explanations at their level. Teachers' requests carry their own context. */
export function audienceFor(user: { role: string; board: string | null; grades: number[] | null }) {
  if (user.role !== "student" || !user.grades?.length) return undefined;
  const board = { cbse: "CBSE ", cisce: "ICSE/ISC " }[user.board ?? ""] ?? "";
  return `a ${board}Class ${user.grades[0]} student`;
}
export type JobRow = typeof schema.renderJobs.$inferSelect;
export type JobVoice = { kind: "clone"; key: string } | { kind: "preset"; model: string; voice: string; instructions: string };
type Progress = { stage?: string; sub?: string; error?: string | null; scenes?: { idx?: number; status: string; duration: number | null; qualityWarnings?: string[] }[] };

/** A running job whose worker has been silent this long is reported as interrupted (BullMQ also re-runs stalled jobs). */
const STALE_MS = 5 * 60_000;

const lockKey = (userId: string, videoId: string) => `job:${userId}:${videoId}`;
const where = (userId: string, videoId: string) => and(eq(schema.renderJobs.userId, userId), eq(schema.renderJobs.videoId, videoId));

export async function getJob(userId: string, videoId: string): Promise<JobRow | null> {
  const [row] = await db().select().from(schema.renderJobs).where(where(userId, videoId)).limit(1);
  return row ?? null;
}

async function update(userId: string, videoId: string, set: Partial<typeof schema.renderJobs.$inferInsert>) {
  await db().update(schema.renderJobs).set({ ...set, updatedAt: new Date() }).where(where(userId, videoId));
  await publishProgress(userId, videoId).catch(() => {});
}

export async function recordCost(userId: string, videoId: string, u: Usage, stage = "script") {
  await db().insert(schema.videoCosts).values({
    userId, videoId, at: Date.now() / 1000, stage, kind: "llm", model: u.model, cost: u.cost, genId: u.genId ?? null,
    meta: { tokens_in: u.tokensIn, tokens_out: u.tokensOut, src: "web" },
  }).catch((e) => console.warn("[costs] couldn't record", videoId, e instanceof Error ? e.message : e));
}

/**
 * opts.batchId tags the job as part of a lesson batch. opts.defer inserts the row without enqueueing
 * its plan job (the batch-solve job enqueues it); the attempt is returned so the caller can do that.
 */
export async function createJob(userId: string, id: string, req: JobRequest, opts: { batchId?: string; defer?: boolean; introSource?: File } = {}): Promise<string> {
  let out = "";
  await withLock(lockKey(userId, id), async () => {
    if (await getJob(userId, id)) throw new Error("A video with this id already exists.");
    if (req.narrator && req.narrator !== "clone" && !presetById(req.narrator)) throw new Error("Unknown voice preset.");
    // Cloned narration is admin-only for now; anyone else (stale settings, old lessons) gets the default preset.
    if (!presetById(req.narrator)) {
      const [u] = await db().select({ platformRole: schema.users.platformRole }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
      if (!u || !canCloneVoice(u)) req = { ...req, narrator: DEFAULT_PRESET };
    }
    const preset = presetById(req.narrator);
    let voice: JobVoice;
    if (preset) voice = { kind: "preset", model: PRESET_TTS_MODEL, voice: preset.voice, instructions: preset.instructions };
    else {
      // Snapshot the reference so re-recording the voice later doesn't change this video mid-render.
      const key = storage.keys.jobVoice(userId, id);
      await withLock(`voice:${userId}`, async () => {
        const [vp] = await db().select().from(schema.voiceProfiles).where(eq(schema.voiceProfiles.userId, userId)).limit(1);
        if (!vp?.referenceKey) throw new Error("Set up your voice first, or pick a preset voice.");
        await storage.copy(vp.referenceKey, key, "audio/mpeg");
      });
      voice = { kind: "clone", key };
    }
    const attempt = randomUUID();
    const sourceKey = opts.introSource ? storage.keys.introSource(userId, id) : undefined;
    let inserted = false;
    try {
      if (sourceKey && opts.introSource) await storage.put(sourceKey, Buffer.from(await opts.introSource.arrayBuffer()));
      await db().insert(schema.renderJobs).values({
        userId, videoId: id, state: "planning", stage: "planning", attempt,
        sub: req.solution ? "Checking the supplied solution" : "Solving and verifying the problem",
        request: req, voice, problem: { text: req.problem, answer: req.answer ?? null }, startedAt: new Date(), batchId: opts.batchId ?? null,
      });
      inserted = true;
      if (!opts.defer) await enqueue({ kind: "plan", userId, videoId: id, attempt });
      out = attempt;
    }
    catch (e) {
      if (inserted) await db().delete(schema.renderJobs).where(where(userId, id));
      await storage.remove(...[sourceKey, voice.kind === "clone" ? voice.key : undefined].filter((key): key is string => Boolean(key))).catch(() => {});
      throw e;
    }
  });
  return out;
}

export function scenesOf(row: JobRow, done: boolean) {
  const script = row.script as Script | null;
  const prog = (row.state === "planning" ? null : row.progress) as Progress | null;
  return script?.scenes.map((s, i) => {
    const p = prog?.scenes?.[i];
    return { idx: s.idx, title: s.title, narration: s.narration, visual: s.visual, duration: p?.duration ?? s.duration, status: done ? "done" : (p?.status ?? "pending"), qualityWarnings: p?.qualityWarnings };
  });
}

function stale(row: JobRow) {
  if (row.state !== "planning" && row.state !== "rendering") return false;
  return !!row.heartbeatAt && Date.now() - row.heartbeatAt.getTime() > STALE_MS;
}

/** The shape the browser polls (GET /api/videos/:id). */
export async function jobState(userId: string, id: string) {
  const row = await getJob(userId, id);
  if (!row) return null;
  const done = row.state === "done" && !!row.finalKey;
  // A silent worker usually means it restarted: BullMQ re-queues the job, so it's only interrupted if nothing will pick it up.
  const requeued = stale(row) && ["waiting", "delayed", "prioritized", "active"].includes(
    (await queuedJobState({ kind: row.state === "planning" ? "plan" : "render", userId, videoId: id, attempt: row.attempt }).catch(() => null)) ?? "");
  const interrupted = stale(row) && !requeued;
  const failed = row.state === "failed" || interrupted;
  const prog = (row.progress ?? {}) as Progress;
  const stage = done ? "done" : row.state === "review" ? "review" : row.state === "planning" ? "planning" : (prog.stage && prog.stage !== "failed" ? prog.stage : row.stage);
  const queued = (row.state === "planning" || row.state === "rendering") && (!row.heartbeatAt || requeued);
  const script = row.script as Script | null;
  return {
    // Costs are admin-only; still resolve late TTS prices here so the ledger fills in while users poll.
    ...(done || failed ? await costSummary(userId, id, false).then(() => ({})).catch(() => ({})) : {}),
    status: done ? "done" : failed ? "failed" : row.state === "paused" ? "paused" : "running",
    stage: stage === "failed" ? "planning" : stage,
    subStatus: (queued ? (requeued ? "Renderer restarted, waiting to resume" : "Waiting for a renderer") : row.state === "rendering" ? prog.sub || row.sub : row.sub) || undefined,
    error: interrupted ? "Generation was interrupted. Retry to resume." : (row.error ?? undefined),
    title: script?.title, scenes: scenesOf(row, done), verificationIssue: script?.verificationIssue,
    url: row.finalKey ? `/api/videos/${id}/file` : undefined,
  };
}

/** Every job for this user, newest first (lets the client rebuild its library if browser storage was lost). */
export async function listJobs(userId: string) {
  return db().select().from(schema.renderJobs).where(eq(schema.renderJobs.userId, userId)).orderBy(desc(schema.renderJobs.createdAt));
}

async function startRender(userId: string, id: string, extra: Partial<typeof schema.renderJobs.$inferInsert> = {}, invalidate?: string[]) {
  const attempt = randomUUID();
  await update(userId, id, { state: "rendering", stage: "voicing", sub: "Starting the renderer", error: null, attempt, heartbeatAt: null, progress: null, ...extra });
  await enqueue({ kind: "render", userId, videoId: id, attempt, ...(invalidate?.length ? { invalidate } : {}) });
}

export async function approveJob(userId: string, id: string, edits?: unknown) {
  await withLock(lockKey(userId, id), async () => {
    const row = await getJob(userId, id);
    if (row?.state !== "review") throw new Error("This script is not awaiting approval.");
    const script = structuredClone(row.script as Script | null);
    if (!script) throw new Error("Script missing.");
    if (script.verificationIssue && edits === undefined) throw new Error(script.verificationIssue);
    if (edits !== undefined) {
      if (!Array.isArray(edits) || edits.length !== script.scenes.length) throw new Error("Keep one entry for each planned scene.");
      script.scenes = edits.map((edit, idx) => {
        for (const field of ["title", "visual", "narration"]) {
          if (typeof edit?.[field] !== "string" || !edit[field].trim() || edit[field].length > 5000) throw new Error("Each scene needs a title, visual and narration under 5000 characters.");
        }
        return { idx, title: edit.title.trim(), visual: edit.visual.trim(), narration: edit.narration.trim(), duration: Math.max(5, Math.round(edit.narration.trim().split(/\s+/).length / 2.5)) };
      });
      const original = row.script as Script;
      if (script.verificationIssue || JSON.stringify(original.scenes) !== JSON.stringify(script.scenes)) {
        const req = row.request as JobRequest;
        await verifyScript(req.problem, req.answer, script.scenes, (u) => void recordCost(userId, id, u), script.solution, undefined, req.source, { examples: !!req.examples || req.style === "eli5", style: req.style });
        delete script.verificationIssue;
      }
    }
    await startRender(userId, id, { script });
  });
}

export async function regenerateScene(userId: string, id: string, idx: number, feedback?: string) {
  await withLock(lockKey(userId, id), async () => {
    const row = await getJob(userId, id);
    const script = structuredClone(row?.script as Script | null);
    if (!row || !script?.scenes[idx]) throw new Error("Scene not found");
    if (!row.finalKey || (row.state !== "done" && row.state !== "failed")) throw new Error("Wait for a completed video before regenerating a scene.");
    const scene = script.scenes[idx] as Script["scenes"][number] & { feedback?: string };
    scene.feedback = feedback?.trim() || undefined;
    await startRender(userId, id, { script }, [`s${(scene.idx ?? idx) + 1}`]);
  });
}

/**
 * Re-render a finished video's opening card with `studyText`. The run archive keeps the narration and scene
 * renders, so this only redraws the card and re-stitches the video: no model or voice calls.
 */
export async function refreshIntro(userId: string, id: string, studyText: string) {
  await withLock(lockKey(userId, id), async () => {
    const row = await getJob(userId, id);
    if (!row?.finalKey || row.state !== "done" || !row.runKey) throw new Error("Only a finished video with a saved run can be refreshed.");
    await startRender(userId, id, { request: { ...(row.request as JobRequest), studyText } });
  });
}

export async function retryJob(userId: string, id: string) {
  await withLock(lockKey(userId, id), async () => {
    const row = await getJob(userId, id);
    if (!row) throw new Error("Nothing to retry");
    if (row.state !== "failed" && row.state !== "paused" && !stale(row)) throw new Error("Only a failed or paused video can be resumed.");
    // A resumed video that fails again should alert admins again.
    if (row.alertDismissedAt) await db().update(schema.renderJobs).set({ alertDismissedAt: null }).where(where(userId, id));
    const req = row.request as JobRequest;
    const script = row.script as Script | null;
    if (!script) {
      const attempt = randomUUID();
      await update(userId, id, { state: "planning", stage: "planning", sub: "Solving and verifying the problem", error: null, attempt, heartbeatAt: null });
      return enqueue({ kind: "plan", userId, videoId: id, attempt });
    }
    if (script.verificationIssue || (req.review && row.stage === "planning")) {
      return update(userId, id, { state: "review", stage: "review", sub: "Waiting for you to check the script", error: null });
    }
    await startRender(userId, id);
  });
}

/** Stop the running stage. The worker keeps finished stages in the run archive, so resuming picks up where it stopped. */
export async function pauseJob(userId: string, id: string) {
  await withLock(lockKey(userId, id), async () => {
    const row = await getJob(userId, id);
    if (!row || (row.state !== "planning" && row.state !== "rendering")) throw new Error("Only a video that is generating can be paused.");
    // A new attempt makes any in-flight result from the old one be discarded.
    await update(userId, id, { state: "paused", sub: "Paused", attempt: randomUUID() });
    await signalCancel(userId, id);
  });
}

export async function deleteJob(userId: string, id: string) {
  await withLock(lockKey(userId, id), async () => {
    await signalCancel(userId, id).catch(() => {});
    // A video that failed without ever finishing gives its credit back.
    const row = await getJob(userId, id);
    if (row?.state === "failed" && !row.finalKey) await releaseVideos(userId, [id]);
    await db().delete(schema.renderJobs).where(where(userId, id));
    await db().delete(schema.videoCosts).where(and(eq(schema.videoCosts.userId, userId), eq(schema.videoCosts.videoId, id)));
    await db().delete(schema.tutorSessions).where(and(eq(schema.tutorSessions.userId, userId), eq(schema.tutorSessions.videoId, id)));
    await db().delete(schema.tutorChats).where(and(eq(schema.tutorChats.userId, userId), eq(schema.tutorChats.videoId, id)));
    await storage.removePrefix(storage.keys.videoDir(userId, id));
  }, true);
}

/* ---------------- Cost ledger (video_costs) ---------------- */

export type CostEntry = { at: number; stage: string; kind: "llm" | "tts"; model: string; cost: number | null; gen_id?: string; scene?: string; chars?: number; tokens_in?: number; tokens_out?: number };
export type CostSummary = { total: number; pending: number; calls: number; byStage: Record<string, number>; entries: CostEntry[] };

const MAX_COST_LOOKUPS = 5;
const COST_LOOKUP_WINDOW = 3600; // seconds; OpenRouter publishes costs within seconds, so older rows never resolve
const resolving = new Set<string>();

type CostRow = typeof schema.videoCosts.$inferSelect;

/** Fill in TTS costs the worker couldn't resolve (OpenRouter publishes them a few seconds after the call). */
async function resolvePending(key: string, rows: CostRow[]) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || resolving.has(key)) return;
  const now = Date.now() / 1000;
  const todo = rows.filter((r) => r.cost === null && r.genId && now - r.at >= 5 && now - r.at < COST_LOOKUP_WINDOW && r.tries < MAX_COST_LOOKUPS);
  if (!todo.length) return;
  resolving.add(key);
  try {
    await Promise.all(todo.map(async (r) => {
      const res = await fetch(`https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(r.genId!)}`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(5_000) }).catch(() => null);
      const d = res?.ok ? (await res.json().catch(() => null))?.data : null;
      const c = d?.total_cost ?? d?.usage;
      if (typeof c === "number") { r.cost = c; await db().update(schema.videoCosts).set({ cost: c }).where(eq(schema.videoCosts.id, r.id)); }
      else await db().update(schema.videoCosts).set({ tries: sql`${schema.videoCosts.tries} + 1` }).where(eq(schema.videoCosts.id, r.id));
    }));
  } catch (e) {
    console.warn("[costs] couldn't resolve pending costs for", key, e instanceof Error ? e.message : e);
  } finally { resolving.delete(key); }
}

export async function costSummary(userId: string, id: string, workerBusy: boolean): Promise<CostSummary> {
  const rows = await db().select().from(schema.videoCosts)
    .where(and(eq(schema.videoCosts.userId, userId), eq(schema.videoCosts.videoId, id))).orderBy(schema.videoCosts.at, schema.videoCosts.id);
  if (!workerBusy) await resolvePending(`${userId}:${id}`, rows);
  const byStage: Record<string, number> = {};
  let total = 0, pending = 0;
  const entries: CostEntry[] = rows.map((r) => ({ ...(r.meta as object ?? {}), at: r.at, stage: r.stage, kind: r.kind as CostEntry["kind"], model: r.model, cost: r.cost, gen_id: r.genId ?? undefined }));
  for (const r of rows) {
    if (r.cost === null) { pending++; continue; }
    total += r.cost;
    byStage[r.stage] = (byStage[r.stage] ?? 0) + r.cost;
  }
  return { total, pending, calls: rows.length, byStage, entries };
}
