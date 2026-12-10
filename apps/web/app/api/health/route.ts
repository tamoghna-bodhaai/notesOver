import { sql } from "drizzle-orm";
import { canCloneVoice, getCurrentUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { hasTools } from "@/lib/server/media";
import { hasKey, MODELS } from "@/lib/server/openrouter";
import { redis } from "@/lib/server/queue";
import { workerStatus } from "@/lib/server/renderer";
import * as storage from "@/lib/server/storage";
import { TTS_MODEL } from "@/lib/server/tts";
import { getProfile } from "@/lib/server/voice";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Never throws: a misconfigured or unreachable service reports false instead of failing the health check. */
const ok = async (fn: () => Promise<unknown>) => { try { await fn(); return true; } catch { return false; } };

/**
 * Service health + the capabilities the client uses to choose real rendering vs. the offline preview.
 * Returns 503 when a backing service is down (Railway healthcheck path).
 */
export async function GET(req: Request) {
  const [database, cache, bucket, worker] = await Promise.all([
    ok(() => db().execute(sql`select 1`)), ok(() => redis().ping()), ok(async () => { if (!(await storage.healthy())) throw new Error(); }), workerStatus(),
  ]);
  let voice = false, clone = false;
  if (database) {
    try {
      const user = await getCurrentUser(req);
      clone = canCloneVoice(user);
      voice = clone && !!(await getProfile(user.id))?.referenceKey;
    } catch { /* signed out */ }
  }
  const services = { database, redis: cache, storage: bucket };
  const up = database && cache && bucket;
  return Response.json({
    ok: up, services, sandbox: worker.sandbox,
    openrouter: hasKey(), ffmpeg: hasTools().ffmpeg, worker: worker.online, voice, clone,
    models: { ...MODELS, tts: TTS_MODEL },
  }, { status: up ? 200 : 503 });
}
