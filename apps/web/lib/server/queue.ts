/** BullMQ queues on Redis. Web enqueues; the worker service (worker/index.ts) consumes. */
import { Queue } from "bullmq";
import IORedis, { type RedisOptions } from "ioredis";
import { env } from "./env";

export const QUEUE = "video-jobs";
/**
 * plan: solve + script (LLM). render: run pipeline.py. Both carry the attempt they belong to.
 * batch-solve: solve every problem of a lesson batch in one call, then enqueue each video's plan job.
 * For batch-solve, videoId is the batch id and `videos` lists the members with their attempts.
 */
export type JobData = { kind: "plan" | "render" | "batch-solve"; userId: string; videoId: string; attempt: string; invalidate?: string[]; videos?: { videoId: string; attempt: string }[] };

const g = globalThis as { __nbRedis?: IORedis; __nbQueue?: Queue<JobData>; __nbExportQueue?: Queue<ExportJobData> };

export function redisOptions(): RedisOptions {
  return { maxRetriesPerRequest: null, enableReadyCheck: true, family: 0 }; // family 0: Railway private network is IPv6
}

export function redis(): IORedis {
  if (!g.__nbRedis) g.__nbRedis = new IORedis(env().REDIS_URL, redisOptions());
  return g.__nbRedis;
}

export function newRedis(): IORedis { return new IORedis(env().REDIS_URL, redisOptions()); }

export function queue(): Queue<JobData> {
  if (!g.__nbQueue) {
    g.__nbQueue = new Queue<JobData>(QUEUE, {
      connection: redis(),
      defaultJobOptions: { attempts: 4, backoff: { type: "exponential", delay: 15_000 }, removeOnComplete: 500, removeOnFail: 1000 },
    });
  }
  return g.__nbQueue;
}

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
  await exportQueue().add("export", data, { jobId: `export_${data.exportId}` });
}

/** One BullMQ job per (video, attempt, kind): re-enqueueing the same attempt is a no-op. */
export async function enqueue(data: JobData) {
  await queue().add(data.kind, data, { jobId: `${data.userId}_${data.videoId}_${data.attempt}_${data.kind}` });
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
  const job = await queue().getJob(`${data.userId}_${data.videoId}_${data.attempt}_${data.kind}`);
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
