import { withUser } from "@/lib/server/auth";
import { env } from "@/lib/server/env";
import { deleteJob, listJobs } from "@/lib/server/jobs";
import { deleteAllBranding } from "@/lib/server/exports";
import { deleteAllCorpora } from "@/lib/server/corpus";
import { deleteAllLessons } from "@/lib/server/lessons";
import { clearSnapshot, loadSnapshot, saveSnapshot } from "@/lib/server/state";
import * as storage from "@/lib/server/storage";
import { changeVoice, purgeVoice } from "@/lib/server/voice";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = withUser(async (_req, user) => Response.json({ state: await loadSnapshot(user.id), userId: user.id, authMode: env().AUTH_MODE }));

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const save = withUser(async (req, user) => {
  const body: unknown = await req.json().catch(() => null);
  if (!isObject(body) || !isObject(body.state) || !(body.base === null || isObject(body.base))) {
    return Response.json({ error: "Reload the app to sync this snapshot." }, { status: 400 });
  }
  await saveSnapshot(user.id, body.base as Record<string, unknown> | null, body.state);
  return Response.json({ ok: true });
});
export const PUT = save;
export const POST = save; // navigator.sendBeacon on page hide

/** DELETE /api/state — erase everything this user has: lessons (and their student links), school branding, textbooks & notes, worksheet files, jobs, videos, voice, records and stored files. */
export const DELETE = withUser(async (_req, user) => {
  // Lessons first, so shared student links stop working before their videos go.
  await deleteAllLessons(user.id);
  await deleteAllBranding(user.id);
  await deleteAllCorpora(user.id);
  for (const job of await listJobs(user.id)) await deleteJob(user.id, job.videoId);
  return changeVoice(user.id, async () => {
    await purgeVoice(user.id);
    await clearSnapshot(user.id);
    await storage.removePrefix(storage.keys.user(user.id));
    return Response.json({ ok: true });
  });
});
