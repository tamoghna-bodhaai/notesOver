import { redis, WORKER_HEARTBEAT } from "./queue";

/** Is at least one render worker alive (it refreshes a Redis key every 15 s)? */
export async function workerStatus(): Promise<{ online: boolean; sandbox?: string }> {
  try {
    const v = await redis().get(WORKER_HEARTBEAT);
    if (!v) return { online: false };
    const hb = JSON.parse(v) as { at: number; sandbox?: string };
    return { online: Date.now() - hb.at < 60_000, sandbox: hb.sandbox };
  } catch { return { online: false }; }
}
