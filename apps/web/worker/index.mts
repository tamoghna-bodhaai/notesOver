/**
 * Render worker service: consumes the video-jobs queue.
 *   plan:   solve + write the script (LLM), then enqueue render (or wait, if the user wants to check it or the answer is unconfirmed)
 *   render: restore the cached run, run services/worker/pipeline.py, sync progress/costs to Postgres,
 *           upload final.mp4 and the run archive to object storage
 * Runs as its own Railway service (Dockerfile.worker). Locally: npm run worker:dev.
 */
import { spawn, execFile } from "node:child_process";
import { existsSync, openSync, closeSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { UnrecoverableError, Worker, type Job } from "bullmq";
import { and, eq, sql } from "drizzle-orm";
import { db, pool, schema, withLock } from "../lib/server/db";
import { env } from "../lib/server/env";
import { cancelChannel, CORPUS_QUEUE, enqueue, EXPORT_QUEUE, newRedis, PLAN_QUEUE, publishProgress, QUEUE, redis, WORKER_HEARTBEAT, type CorpusJobData, type ExportJobData, type JobData } from "../lib/server/queue";
import * as storage from "../lib/server/storage";
import { setBudgetPatience } from "../lib/server/openrouter";
import { generateScript, type Script } from "../lib/server/script";
import { batchSolve } from "../lib/server/batchSolve";
import { inArray } from "drizzle-orm";
import { solutionText } from "../lib/server/solver";
import { presetById } from "../lib/presets";
import type { JobRequest, JobVoice } from "../lib/server/jobs";
import { jobStudyText } from "../lib/server/lessons";
import { CORPUS_FILE_PAGES } from "../lib/corpus";
import { detectCorpusStyle, failCorpusFile, failCorpusStyle, findFileItems, readCorpusFile, UnreadableFile } from "../lib/server/corpusReader";
import { notifyVideo } from "../lib/server/notifications";
import { formatProblemStatement } from "../lib/problem-text";
import * as Sentry from "@sentry/node";

// Error tracking, only when SENTRY_DSN is set (see instrumentation.ts for the web service).
if (process.env.SENTRY_DSN) {
  Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.RAILWAY_ENVIRONMENT_NAME ?? process.env.NODE_ENV, release: process.env.RAILWAY_GIT_COMMIT_SHA });
}
const report = (err: unknown, tags: Record<string, string | undefined>) => { if (process.env.SENTRY_DSN) Sentry.captureException(err, { tags }); };

const run = promisify(execFile);
const REPO = path.resolve(import.meta.dirname, "../../..");
const WORKER_DIR = process.env.WORKER_DIR ?? path.join(REPO, "services", "worker");
const WORK_DIR = process.env.WORK_DIR ?? path.join(os.tmpdir(), "xplain-runs");
/** Videos rendering at once. Each render also runs its scenes in parallel, sharing the machine's render slots. */
const CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY ?? 3));
/** Scripts and batch solves at once: they only wait on model calls, so they don't compete for CPU. */
const PLAN_CONCURRENCY = Math.max(1, Number(process.env.PLAN_CONCURRENCY ?? 10));
const SYNC_MS = 2_000;

const log = (msg: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), svc: "worker", msg, ...extra }));

/* ---------------- shared helpers ---------------- */

const where = (d: JobData) => and(eq(schema.renderJobs.userId, d.userId), eq(schema.renderJobs.videoId, d.videoId));
const current = (d: JobData) => and(where(d), eq(schema.renderJobs.attempt, d.attempt));

async function load(d: JobData) {
  const [row] = await db().select().from(schema.renderJobs).where(current(d)).limit(1);
  return row ?? null;
}

/** Write only if this job still owns the row (a pause/retry/delete changes the attempt). */
async function patch(d: JobData, set: Partial<typeof schema.renderJobs.$inferInsert>) {
  const r = await db().update(schema.renderJobs).set({ ...set, updatedAt: new Date() }).where(current(d)).returning({ v: schema.renderJobs.videoId });
  await publishProgress(d.userId, d.videoId).catch(() => {});
  // Finished or failed: leave a notification so the teacher hears about it even if they closed the tab.
  if (r.length && (set.state === "done" || set.state === "failed")) {
    await notifyVideo(d.userId, d.videoId, set.state === "done" ? "video_ready" : "video_failed", { error: set.error })
      .catch((e) => log("notify failed", { videoId: d.videoId, error: String(e) }));
  }
  return r.length > 0;
}

/** Cancellation: pause/delete publish on Redis; each running job holds an AbortController. */
const running = new Map<string, AbortController>();
let shuttingDown = false;
const runKey = (d: { userId: string; videoId: string }) => `${d.userId}:${d.videoId}`;

/* ---------------- plan ---------------- */

async function plan(d: JobData, signal: AbortSignal) {
  const row = await load(d);
  if (!row || row.state !== "planning") return;
  await patch(d, { heartbeatAt: new Date() });
  const beat = setInterval(() => void patch(d, { heartbeatAt: new Date() }).catch(() => {}), 30_000);
  const req = row.request as JobRequest;
  let script: Script | undefined, message: string | undefined;
  try {
    script = await generateScript(req.problem, req.answer, req.length, req.style, presetById(req.narrator)?.language ?? "en", (u) => {
      void db().insert(schema.videoCosts).values({ userId: d.userId, videoId: d.videoId, at: Date.now() / 1000, stage: "script", kind: "llm", model: u.model, cost: u.cost, genId: u.genId ?? null, meta: { tokens_in: u.tokensIn, tokens_out: u.tokensOut, src: "worker" } }).catch(() => {});
    }, [req.audience && `This is for ${req.audience}. Use methods and vocabulary from that level.`, req.instructions].filter(Boolean).join("\n") || undefined, req.review || req.askIfUnsure, req.solution, signal, req.presolved, req.source, { examples: req.examples, lessonExamples: req.lessonExamples });
  } catch (e) {
    if (signal.aborted) return;
    message = e instanceof Error ? e.message : String(e);
    // Students can't edit the script, so scene-by-scene reviewer notes are no use to them.
    if (req.audience && message.startsWith("Script needs correction")) message = "We couldn’t confirm the answer, so we didn’t make the video. Try again, or add more detail to your question.";
  } finally { clearInterval(beat); }
  await withLock(`job:${d.userId}:${d.videoId}`, async () => {
    if (!(await load(d))) return; // paused/deleted/restarted meanwhile
    if (!script) { await patch(d, { state: "failed", error: message || "Planning failed.", heartbeatAt: null }); return; }
    const problem = script.solution ? { text: req.problem, answer: req.answer ?? null, solution: solutionText(script.solution) } : undefined;
    if (req.review || script.verificationIssue) {
      await patch(d, { script, ...(problem ? { problem } : {}), state: "review", stage: "review", sub: "Waiting for you to check the script", heartbeatAt: null });
      return;
    }
    await patch(d, { script, ...(problem ? { problem } : {}), state: "rendering", stage: "voicing", sub: "Starting the renderer", heartbeatAt: null, progress: null });
    await enqueue({ ...d, kind: "render" });
  }, true);
}

/* ---------------- batch-solve (lesson batch runs) ---------------- */

/**
 * Solve a lesson batch's problems together, attach each confirmed solution to its job as `presolved`, then
 * enqueue every member's plan job. Members whose attempt changed (paused/deleted/restarted) are skipped.
 * The batch's LLM cost is split evenly across its members' cost ledgers.
 */
async function solveBatch(d: JobData, signal: AbortSignal) {
  const members = d.videos ?? [];
  if (!members.length) return;
  const rows = await db().select().from(schema.renderJobs)
    .where(and(eq(schema.renderJobs.userId, d.userId), inArray(schema.renderJobs.videoId, members.map((m) => m.videoId))));
  const live = rows.filter((r) => r.state === "planning" && members.some((m) => m.videoId === r.videoId && m.attempt === r.attempt));
  if (!live.length) return;
  for (const r of live) await patch({ ...d, videoId: r.videoId, attempt: r.attempt }, { heartbeatAt: new Date(), sub: `Solving the batch (${live.length} problems)` });
  // Keep members' heartbeats fresh while the (long) batch calls run, or the UI reports them as interrupted.
  const beat = setInterval(() => { for (const r of live) void patch({ ...d, videoId: r.videoId, attempt: r.attempt }, { heartbeatAt: new Date() }).catch(() => {}); }, 30_000);
  const usages: { model: string; cost: number | null; genId?: string; tokensIn?: number; tokensOut?: number }[] = [];
  let solved = new Map<string, import("../lib/server/solver").Solution>();
  try {
    solved = await batchSolve(live.map((r) => { const q = r.request as JobRequest; return { id: r.videoId, problem: q.problem, answer: q.answer, solution: q.solution, source: q.source }; }), (u) => usages.push(u), signal);
  } catch (e) {
    if (signal.aborted) { clearInterval(beat); return; }
    log("batch solve failed; members will solve individually", { batch: d.videoId, error: e instanceof Error ? e.message : String(e) });
  }
  clearInterval(beat);
  const at = Date.now() / 1000;
  for (const r of live) {
    for (const u of usages) {
      await db().insert(schema.videoCosts).values({ userId: d.userId, videoId: r.videoId, at, stage: "script", kind: "llm", model: u.model, cost: u.cost === null ? null : u.cost / live.length, meta: { tokens_in: u.tokensIn, tokens_out: u.tokensOut, src: "batch", batch: d.videoId, share: live.length } }).catch(() => {});
    }
    const m = { ...d, kind: "plan" as const, videoId: r.videoId, attempt: r.attempt, videos: undefined };
    await withLock(`job:${d.userId}:${r.videoId}`, async () => {
      const cur = await load(m);
      if (!cur || cur.state !== "planning") return;
      const presolved = solved.get(r.videoId);
      await patch(m, { heartbeatAt: null, sub: presolved ? "Solved in batch, writing the script" : "Solving and verifying the problem", ...(presolved ? { request: { ...(cur.request as JobRequest), presolved } } : {}) });
      await enqueue(m);
    }, true);
  }
  log("batch solved", { batch: d.videoId, members: live.length, presolved: solved.size });
}

/* ---------------- render ---------------- */

type Progress = { stage?: string; sub?: string; error?: string | null };

async function readJSON<T>(file: string): Promise<T | null> {
  try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { return null; }
}

/** Replace this video's pipeline cost rows with the current costs.jsonl (the pipeline rewrites lines as costs resolve). */
async function syncCosts(d: JobData, dir: string) {
  const text = await readFile(path.join(dir, "costs.jsonl"), "utf8").catch(() => null);
  if (text === null) return;
  const rows = text.split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  await db().transaction(async (tx) => {
    await tx.delete(schema.videoCosts).where(and(eq(schema.videoCosts.userId, d.userId), eq(schema.videoCosts.videoId, d.videoId), sql`${schema.videoCosts.meta}->>'src' = 'pipeline'`));
    if (!rows.length) return;
    await tx.insert(schema.videoCosts).values(rows.map((r) => {
      const { at, stage, kind, model, cost, gen_id, ...meta } = r;
      return { userId: d.userId, videoId: d.videoId, at: Number(at) || Date.now() / 1000, stage: String(stage ?? "render"), kind: String(kind ?? "llm"), model: String(model ?? ""), cost: typeof cost === "number" ? cost : null, genId: gen_id ?? null, meta: { ...meta, src: "pipeline" } };
    }));
  });
}

/** Pipeline rows from earlier attempts, for when the run archive is gone (keeps the ledger whole). */
async function seedCosts(d: JobData, dir: string) {
  const rows = await db().select().from(schema.videoCosts).where(and(eq(schema.videoCosts.userId, d.userId), eq(schema.videoCosts.videoId, d.videoId), sql`${schema.videoCosts.meta}->>'src' = 'pipeline'`));
  if (!rows.length) return;
  const lines = rows.map((r) => { const { src: _src, ...meta } = (r.meta ?? {}) as Record<string, unknown>; return JSON.stringify({ at: r.at, stage: r.stage, kind: r.kind, model: r.model, cost: r.cost, gen_id: r.genId, ...meta }); });
  await writeFile(path.join(dir, "costs.jsonl"), lines.join("\n") + "\n");
}

async function archiveRun(d: JobData, dir: string) {
  const tar = path.join(os.tmpdir(), `run-${d.userId}-${d.videoId}-${process.pid}.tar.gz`);
  try {
    await run("tar", ["-czf", tar, "--exclude=./media", "--exclude=./final.mp4", "--exclude=./voice.mp3", "--exclude=./intro-source", "--exclude=./worker.log", "-C", dir, "."], { maxBuffer: 16 << 20 });
    await storage.putFile(storage.keys.run(d.userId, d.videoId), tar, "application/gzip");
    return storage.keys.run(d.userId, d.videoId);
  } finally { await rm(tar, { force: true }); }
}

function tail(text: string, n = 1500) { return text.length > n ? text.slice(-n) : text; }

async function render(d: JobData, signal: AbortSignal) {
  const row = await load(d);
  if (!row || row.state !== "rendering") return;
  if (!row.script) { await patch(d, { state: "failed", error: "Script missing." }); return; }
  const dir = path.join(WORK_DIR, d.userId, d.videoId);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  try {
    await patch(d, { heartbeatAt: new Date(), sub: "Preparing the renderer" });
    // Restore cached stages from earlier attempts (any worker may have produced them).
    const archive = path.join(dir, ".run.tar.gz");
    if (row.runKey && (await storage.download(row.runKey, archive))) {
      await run("tar", ["-xzf", archive, "-C", dir]);
      await rm(archive, { force: true });
    }
    if (!existsSync(path.join(dir, "costs.jsonl"))) await seedCosts(d, dir);
    for (const sid of d.invalidate ?? []) {
      for (const f of [`scenes/${sid}.py`, `parts/${sid}.mp4`, `parts/${sid}.quality.json`, `media/videos/${sid}`]) await rm(path.join(dir, f), { recursive: true, force: true });
    }
    await rm(path.join(dir, "progress.json"), { force: true });
    const req = row.request as JobRequest;
    const studyText = await jobStudyText(row);
    if (req.introFigures && !(await storage.download(storage.keys.introSource(d.userId, d.videoId), path.join(dir, "intro-source")))) {
      await patch(d, { state: "failed", error: "The original figure file for this video is missing. Start a new explanation from the source upload.", heartbeatAt: null });
      return;
    }
    await writeFile(path.join(dir, "problem.json"), JSON.stringify({
      ...(row.problem ?? { text: req.problem }),
      studyText,
      introText: formatProblemStatement(req.problem),
      introFigures: req.introFigures,
    }));
    await writeFile(path.join(dir, "script.json"), JSON.stringify(row.script));
    const voice = row.voice as JobVoice | null;
    let voiceArg: string;
    if (voice?.kind === "preset") {
      voiceArg = path.join(dir, "voice.json");
      await writeFile(voiceArg, JSON.stringify({ model: voice.model, voice: voice.voice, instructions: voice.instructions }));
    } else {
      voiceArg = path.join(dir, "voice.mp3");
      if (!voice?.key || !(await storage.download(voice.key, voiceArg))) { await patch(d, { state: "failed", error: "The voice reference for this video is missing. Set up your voice again.", heartbeatAt: null }); return; }
    }
    if (signal.aborted) return;

    const logFd = openSync(path.join(dir, "worker.log"), "a");
    const child = spawn("uv", ["run", "--no-sync", "python", "pipeline.py", path.join(dir, "problem.json"), path.join(dir, "script.json"), voiceArg, "--out", dir], {
      cwd: WORKER_DIR, detached: true, stdio: ["ignore", logFd, logFd], env: process.env,
    });
    closeSync(logFd);
    const kill = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { try { child.kill("SIGTERM"); } catch {} } };
    signal.addEventListener("abort", kill, { once: true });
    const exit = new Promise<number>((resolve) => { child.once("exit", (code) => resolve(code ?? 1)); child.once("error", () => resolve(127)); });

    let syncing = false;
    const sync = async () => {
      if (syncing) return;
      syncing = true;
      try {
        const progress = await readJSON<Progress & Record<string, unknown>>(path.join(dir, "progress.json"));
        await patch(d, { heartbeatAt: new Date(), ...(progress ? { progress, stage: progress.stage && progress.stage !== "failed" ? progress.stage : "voicing", sub: progress.sub || null } : {}) });
        await syncCosts(d, dir);
      } catch (e) { log("sync failed", { videoId: d.videoId, error: String(e) }); }
      finally { syncing = false; }
    };
    const timer = setInterval(() => void sync(), SYNC_MS);
    const code = await exit;
    clearInterval(timer);
    signal.removeEventListener("abort", kill);
    while (syncing) await new Promise((r) => setTimeout(r, 50));
    await sync();
    if (signal.aborted) { await archiveRun(d, dir).then((k) => db().update(schema.renderJobs).set({ runKey: k }).where(where(d))).catch(() => {}); return; }

    const runKeyStored = await archiveRun(d, dir).catch((e) => { log("archive failed", { videoId: d.videoId, error: String(e) }); return row.runKey; });
    const progress = await readJSON<Progress>(path.join(dir, "progress.json"));
    const final = path.join(dir, "final.mp4");
    if (code === 0 && existsSync(final) && progress?.stage === "done") {
      await storage.putFile(storage.keys.final(d.userId, d.videoId), final, "video/mp4");
      await patch(d, { state: "done", stage: "done", sub: null, error: null, finalKey: storage.keys.final(d.userId, d.videoId), runKey: runKeyStored, finishedAt: new Date(), heartbeatAt: null });
      log("render done", { userId: d.userId, videoId: d.videoId });
    } else {
      const logText = await readFile(path.join(dir, "worker.log"), "utf8").catch(() => "");
      const error = progress?.error || (code === 127 ? "The renderer could not start (is uv installed?)." : `Rendering failed. ${tail(logText, 400)}`);
      await patch(d, { state: "failed", error, runKey: runKeyStored, heartbeatAt: null });
      log("render failed", { userId: d.userId, videoId: d.videoId, code, logTail: tail(logText) });
      report(new Error(`Render failed: ${String(error).slice(0, 200)}`), { stage: "render", userId: d.userId, videoId: d.videoId });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* ---------------- service ---------------- */

/* ---------------- worksheet files (PDF / Word) ---------------- */

const EXPORT_TIMEOUT_MS = 120_000;

/** Render one worksheet_exports row with services/worker/export.py and store the file. No model calls. */
async function renderExport(d: ExportJobData) {
  const t = schema.worksheetExports;
  const [row] = await db().select().from(t).where(and(eq(t.id, d.exportId), eq(t.userId, d.userId))).limit(1);
  if (!row || row.status === "done" || !row.request) return;
  await db().update(t).set({ status: "rendering", updatedAt: new Date() }).where(eq(t.id, row.id));
  const dir = path.join(WORK_DIR, d.userId, `export-${row.id}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  try {
    await writeFile(path.join(dir, "request.json"), JSON.stringify(row.request));
    try {
      await run("uv", ["run", "--no-sync", "python", "export.py", path.join(dir, "request.json"), "--out", path.join(dir, "out")],
        { cwd: WORKER_DIR, timeout: EXPORT_TIMEOUT_MS, maxBuffer: 8 << 20 });
    } catch (e) {
      const stderr = (e as { stderr?: string }).stderr ?? String(e);
      log("export failed", { exportId: row.id, error: tail(stderr, 800) });
      throw new Error(/Invalid export request/.test(stderr)
        ? "Something on this worksheet couldn't be read. Check the branding and questions, then try again."
        : "The worksheet couldn't be typeset. Try again.");
    }
    const file = path.join(dir, "out", `out.${row.format}`);
    const key = storage.keys.worksheet(d.userId, row.hash, row.format);
    const type = row.format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    await storage.putFile(key, file, type);
    await db().update(t).set({ status: "done", key, error: null, request: null, updatedAt: new Date() }).where(eq(t.id, row.id));
    log("export done", { exportId: row.id, format: row.format });
  } catch (e) {
    await db().update(t).set({ status: "failed", error: e instanceof Error ? e.message : String(e), updatedAt: new Date() }).where(eq(t.id, row.id));
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* ---------------- textbooks & notes ---------------- */

async function processCorpusJob(job: Job<CorpusJobData>) {
  const d = job.data;
  log("corpus start", d);
  if (d.kind === "style") return detectCorpusStyle(d.corpusId);
  if (d.kind === "items") return findFileItems(d.corpusId, d.fileId);
  const dir = path.join(WORK_DIR, `corpus-${d.fileId}-${job.id}`);
  try {
    await readCorpusFile(d.fileId, async (pdf) => {
      await rm(dir, { recursive: true, force: true });
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, "source.pdf"), pdf);
      const { stdout } = await run("uv", ["run", "--no-sync", "python", "split_source.py", path.join(dir, "source.pdf"), "--out", path.join(dir, "pages"), "--max-pages", String(CORPUS_FILE_PAGES)],
        { cwd: WORKER_DIR, timeout: 120_000 }).catch((e) => { if ((e as { code?: unknown }).code === 2 && e.stdout) return e as { stdout: string }; throw e; });
      const out = JSON.parse(String(stdout).trim().split("\n").pop()!) as { pages?: number; error?: string };
      if (out.error) throw new UnreadableFile(out.error);
      return Array.from({ length: out.pages ?? 0 }, (_, i) => path.join(dir, "pages", `${String(i + 1).padStart(4, "0")}.pdf`));
    }, async (figures, image) => {
      await mkdir(dir, { recursive: true });
      const source = path.join(dir, image ? "source.image" : "source.pdf");
      if (image) await writeFile(source, image);
      const request = path.join(dir, `figures-${figures[0].page}.json`);
      await writeFile(request, JSON.stringify(figures));
      await run("uv", ["run", "--no-sync", "python", "book_figures.py", source, request], { cwd: WORKER_DIR, timeout: 60000 });
      return JSON.parse(await readFile(request, "utf8")) as string[];
    }, d.kind === "figures");
    log("corpus file read", d);
  } catch (e) {
    if (e instanceof UnreadableFile) throw new UnrecoverableError(e.message);
    throw e;
  } finally { await rm(dir, { recursive: true, force: true }); }
}

async function onCorpusFailed(job: Job<CorpusJobData> | undefined, err: Error) {
  log("corpus job error", { ...job?.data, error: err.message, attemptsMade: job?.attemptsMade });
  const final = err instanceof UnrecoverableError || err.name === "UnrecoverableError";
  if (!job || (!final && job.attemptsMade < (job.opts.attempts ?? 1))) return;
  if (job.data.kind === "style") await failCorpusStyle(job.data.corpusId);
  else if (job.data.kind === "figures") await failCorpusFile(job.data.corpusId, job.data.fileId, "Couldn’t read pictures. Your text is unchanged.", true);
  else if (job.data.kind === "read") await failCorpusFile(job.data.corpusId, job.data.fileId, final ? err.message : "Reading stopped partway. Try again to carry on from there.");
}

async function sandboxMode(): Promise<string> {
  const want = process.env.RENDER_SANDBOX ?? "auto";
  if (want === "none") return "none";
  try {
    await run("uv", ["run", "--no-sync", "python", "-c", "from render_sandbox import check_sandbox; check_sandbox()"], { cwd: WORKER_DIR, timeout: 60_000, env: { ...process.env, RENDER_SANDBOX: "bwrap" } });
    return "bwrap";
  } catch (e) {
    if (want === "bwrap") throw new Error("RENDER_SANDBOX=bwrap but bubblewrap could not start: " + String(e));
    log("bubblewrap unavailable; using reduced isolation (RENDER_SANDBOX=none)", { reason: String(e).slice(0, 300) });
    return "none";
  }
}

async function main() {
  env(); // fail fast on bad config
  setBudgetPatience(Number(process.env.OPENROUTER_MAX_WAIT ?? 900) * 1000); // background jobs can wait for budget
  const mode = await sandboxMode();
  process.env.RENDER_SANDBOX = mode;
  log("worker starting", { concurrency: CONCURRENCY, planConcurrency: PLAN_CONCURRENCY, sandbox: mode, workDir: WORK_DIR });

  const sub = newRedis();
  await sub.subscribe(cancelChannel);
  sub.on("message", (_ch, msg) => {
    try { const m = JSON.parse(msg); running.get(runKey(m))?.abort(); } catch {}
  });

  const processVideoJob = async (job: Job<JobData>) => {
    const d = job.data;
    const ac = new AbortController();
    running.get(runKey(d))?.abort();
    running.set(runKey(d), ac);
    log("job start", { kind: d.kind, userId: d.userId, videoId: d.videoId, attempt: job.attemptsMade + 1 });
    try {
      if (d.kind === "batch-solve") await solveBatch(d, ac.signal);
      else if (d.kind === "plan") await plan(d, ac.signal);
      else await render(d, ac.signal);
      // Interrupted by a deploy/restart, not by the user: fail this try so BullMQ retries it (resuming from the run archive).
      if (shuttingDown && ac.signal.aborted) {
        // Clear the heartbeat so the UI shows it queued rather than interrupted while BullMQ re-runs it.
        if (d.kind !== "batch-solve") await patch(d, { heartbeatAt: null, sub: "Renderer restarted, waiting to resume" }).catch(() => {});
        throw new Error("The renderer restarted. Resuming.");
      }
    } finally { if (running.get(runKey(d)) === ac) running.delete(runKey(d)); }
  };
  const videoWorkerOpts = { lockDuration: 120_000, stalledInterval: 60_000, maxStalledCount: 2 };
  // Renders (and any plan job queued before the queues were split).
  const worker = new Worker<JobData>(QUEUE, processVideoJob, { connection: newRedis(), concurrency: CONCURRENCY, ...videoWorkerOpts });
  // Scripts and batch solves.
  const planWorker = new Worker<JobData>(PLAN_QUEUE, processVideoJob, { connection: newRedis(), concurrency: PLAN_CONCURRENCY, ...videoWorkerOpts });

  // Worksheet files: short jobs on their own queue, so a download never waits behind a video render.
  const exportWorker = new Worker<ExportJobData>(EXPORT_QUEUE, async (job: Job<ExportJobData>) => {
    log("export start", { exportId: job.data.exportId, userId: job.data.userId });
    await renderExport(job.data);
  }, { connection: newRedis(), concurrency: 2, lockDuration: 150_000 });
  exportWorker.on("failed", (job, err) => report(err, { stage: "export", userId: job?.data.userId }));

  const corpusWorker = new Worker<CorpusJobData>(CORPUS_QUEUE, processCorpusJob, { connection: newRedis(), concurrency: 3, lockDuration: 120_000 });
  corpusWorker.on("failed", (job, err) => {
    if (!(err instanceof UnrecoverableError)) report(err, { stage: "corpus" });
    void onCorpusFailed(job, err).catch((e) => log("corpus failure not saved", { error: String(e) }));
  });

  const onFailed = async (job: Job<JobData> | undefined, err: Error) => {
    log("job error", { videoId: job?.data.videoId, error: err.message, attemptsMade: job?.attemptsMade });
    report(err, { stage: job?.data.kind, userId: job?.data.userId, videoId: job?.data.videoId });
    if (job && job.data.kind !== "batch-solve" && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      await patch(job.data, { state: "failed", error: err.message, heartbeatAt: null }).catch(() => {});
    }
  };
  worker.on("failed", onFailed);
  planWorker.on("failed", onFailed);

  const beat = async () => { await redis().set(WORKER_HEARTBEAT, JSON.stringify({ at: Date.now(), sandbox: mode, host: os.hostname() }), "EX", 45).catch(() => {}); };
  await beat();
  const beatTimer = setInterval(() => void beat(), 15_000);

  const port = Number(process.env.PORT ?? 8081);
  const http = createServer((req, res) => {
    if (req.url === "/healthz") {
      const ok = worker.isRunning() && planWorker.isRunning();
      res.writeHead(ok ? 200 : 503, { "content-type": "application/json" }); res.end(JSON.stringify({ ok, sandbox: mode, active: running.size })); return;
    }
    res.writeHead(404); res.end();
  }).listen(port, () => log("health endpoint listening", { port }));

  const shutdown = async (sig: string) => {
    log("shutting down", { sig, active: running.size });
    shuttingDown = true;
    clearInterval(beatTimer);
    http.close();
    // Stop taking jobs; let BullMQ hand unfinished ones to another worker (they resume from the run archive).
    for (const ac of running.values()) ac.abort();
    await Promise.all([worker.close(), planWorker.close()]).catch(() => {});
    await exportWorker.close().catch(() => {});
    await corpusWorker.close().catch(() => {});
    await sub.quit().catch(() => {});
    await redis().quit().catch(() => {});
    await pool().end().catch(() => {});
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch(async (e) => { console.error(e); report(e, { stage: "boot" }); await Sentry.flush(2000).catch(() => {}); process.exit(1); });
