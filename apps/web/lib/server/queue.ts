/** BullMQ queues on Redis. Web enqueues; the worker service (worker/index.ts) consumes. */
import { Queue } from "bullmq";
import IORedis, { type RedisOptions } from "ioredis";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "./db";
import { env } from "./env";

/**
 * Two queues so a 30-second script never waits behind 8-minute renders:
 *   QUEUE (renders) is CPU-bound and runs a few at a time per worker.
 *   PLAN_QUEUE (plan + batch-solve) only waits on model calls and runs many at a time.
 * The render worker still accepts any kind, so jobs queued before this split finish normally.
 */
export const QUEUE = "video-jobs";
export const PLAN_QUEUE = "video-plan";
/**
 * plan: solve + script (LLM). render: run pipeline.py. Both carry the attempt they belong to.
 * batch-solve: solve every problem of a lesson batch in one call, then enqueue each video's plan job.
 * For batch-solve, videoId is the batch id and `videos` lists the members with their attempts.
 */
export type JobData = { kind: "plan" | "render" | "batch-solve"; userId: string; videoId: string; attempt: string; invalidate?: string[]; videos?: { videoId: string; attempt: string }[] };

const g = globalThis as { __nbRedis?: IORedis; __nbQueue?: Queue<JobData>; __nbPlanQueue?: Queue<JobData>; __nbExportQueue?: Queue<ExportJobData>; __nbCorpusQueue?: Queue<CorpusJobData> };

export function redisOptions(): RedisOptions {
  return { maxRetriesPerRequest: null, enableReadyCheck: true, family: 0 }; // family 0: Railway private network is IPv6
}

export function redis(): IORedis {
  if (!g.__nbRedis) g.__nbRedis = new IORedis(env().REDIS_URL, redisOptions());
  return g.__nbRedis;
}

export function newRedis(): IORedis { return new IORedis(env().REDIS_URL, redisOptions()); }

const videoJobOptions = { attempts: 4, backoff: { type: "exponential", delay: 15_000 }, removeOnComplete: 500, removeOnFail: 1000 } as const;

export function queue(): Queue<JobData> {
  if (!g.__nbQueue) g.__nbQueue = new Queue<JobData>(QUEUE, { connection: redis(), defaultJobOptions: videoJobOptions });
  return g.__nbQueue;
}

export function planQueue(): Queue<JobData> {
  if (!g.__nbPlanQueue) g.__nbPlanQueue = new Queue<JobData>(PLAN_QUEUE, { connection: redis(), defaultJobOptions: videoJobOptions });
  return g.__nbPlanQueue;
}

const queueFor = (kind: JobData["kind"]) => (kind === "render" ? queue() : planQueue());

/**
 * Worksheet files (PDF/Word) have their own queue and worker, so a download never waits behind a video render.
 * One job per export row: asking again while it's queued is a no-op.
 */
export const EXPORT_QUEUE = "notesover-exports";
export type ExportJobData = { exportId: string; userId: string };
export function exportQueue(): Queue<ExportJobData> {
  if (!g.__nbExportQueue) {
    g.__nbExportQueue = new Queue<ExportJobData>(EXPORT_QUEUE, {
      connection: redis(),
      defaultJobOptions: { attempts: 2, backoff: { type: "fixed", delay: 3_000 }, removeOnComplete: 500, removeOnFail: 1000 },
    });
  }
  return g.__nbExportQueue;
}
export async function enqueueExport(data: ExportJobData) {
  const queue = exportQueue();
  const jobId = `export_${data.exportId}`;
  // BullMQ keeps terminal jobs. Adding the same id would silently leave a retry queued forever.
  const previous = await queue.getJob(jobId);
  const state = await previous?.getState();
  if (previous && (state === "failed" || state === "completed")) {
    await previous.retry(state, { resetAttemptsMade: true, resetAttemptsStarted: true });
    return;
  }
  await queue.add("export", data, { jobId });
}

/**
 * Reading textbooks & notes: model calls only, on its own queue so an upload never waits behind a render.
 * read: transcribe one file into sections. items: find the definitions, examples and questions in it. style: work out the teaching style once every file is read.
 */
export const CORPUS_QUEUE = "notesover-corpus";
export type CorpusJobData = { kind: "read" | "figures"; corpusId: string; fileId: string } | { kind: "items"; corpusId: string; fileId: string } | { kind: "style"; corpusId: string };
export function corpusQueue(): Queue<CorpusJobData> {
  if (!g.__nbCorpusQueue) {
    g.__nbCorpusQueue = new Queue<CorpusJobData>(CORPUS_QUEUE, {
      connection: redis(),
      defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 500, removeOnFail: 1000 },
    });
  }
  return g.__nbCorpusQueue;
}
export async function enqueueCorpus(data: CorpusJobData) { await corpusQueue().add(data.kind, data); }

const MAX_PRIORITY = 2_097_152; // BullMQ's lowest priority; 1 is the highest

/**
 * Fair order across teachers: the fewer videos a teacher already has in progress, the sooner their job runs.
 * A teacher's first video goes ahead of another teacher's eighth batch item, and a single video started from
 * the UI goes ahead of a batch item at the same load. Jobs at the same priority stay first in, first out.
 * Every job gets a priority, because BullMQ runs jobs without one ahead of all prioritized jobs.
 */
export function fairPriority(othersInProgress: number, batch: boolean) {
  return Math.min(1 + 2 * Math.max(0, othersInProgress) + (batch ? 1 : 0), MAX_PRIORITY);
}

async function priorityFor(data: JobData) {
  const t = schema.renderJobs;
  const members = new Set([data.videoId, ...(data.videos ?? []).map((m) => m.videoId)]);
  try {
    const rows = await db().select({ videoId: t.videoId, batchId: t.batchId }).from(t)
      .where(and(eq(t.userId, data.userId), inArray(t.state, ["planning", "rendering"])));
    const batch = data.kind === "batch-solve" || !!rows.find((r) => r.videoId === data.videoId)?.batchId;
    return fairPriority(rows.filter((r) => !members.has(r.videoId)).length, batch);
  } catch (e) {
    console.warn("[queue] couldn't compute priority; using the default", e instanceof Error ? e.message : e);
    return fairPriority(2, data.kind === "batch-solve");
  }
}

/** One BullMQ job per (video, attempt, kind): re-enqueueing the same attempt is a no-op. */
export async function enqueue(data: JobData) {
  await queueFor(data.kind).add(data.kind, data, { jobId: `${data.userId}_${data.videoId}_${data.attempt}_${data.kind}`, priority: await priorityFor(data) });
}

/** Ask whichever worker is running this video to stop (pause/delete/restart). */
export const cancelChannel = "video-cancel";
export async function signalCancel(userId: string, videoId: string) {
  await redis().publish(cancelChannel, JSON.stringify({ userId, videoId }));
}

/** Progress fan-out for SSE (GET /api/videos/:id/events). */
export const progressChannel = (userId: string, videoId: string) => `video:${userId}:${videoId}`;
export async function publishProgress(userId: string, videoId: string) {
  await redis().publish(progressChannel(userId, videoId), String(Date.now()));
}

/** Where this video's current job sits in the queue (waiting/delayed/active/…), or null if it has none. */
export async function queuedJobState(data: Pick<JobData, "kind" | "userId" | "videoId" | "attempt">) {
  const id = `${data.userId}_${data.videoId}_${data.attempt}_${data.kind}`;
  // A plan job queued before the split may still sit on the render queue.
  const job = (await queueFor(data.kind).getJob(id)) ?? (data.kind === "render" ? undefined : await queue().getJob(id));
  return job ? await job.getState() : null;
}

export const WORKER_HEARTBEAT = "worker:heartbeat";

/** Fixed-window rate limit per user for paid endpoints. Returns false when over the limit. */
export async function rateLimit(userId: string, bucket: string, limit: number, windowSec: number): Promise<boolean> {
  const k = `rl:${bucket}:${userId}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  const n = await redis().incr(k);
  if (n === 1) await redis().expire(k, windowSec);
  return n <= limit;
}
