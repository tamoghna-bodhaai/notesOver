import { clearSnapshot, loadSnapshot, saveSnapshot } from "@/lib/server/db";
import { deleteJob, listJobs } from "@/lib/server/jobs";
import { changeVoice, purgeVoice } from "@/lib/server/voice";
import { safeId } from "@/lib/server/paths";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return Response.json({ state: loadSnapshot() });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function save(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  if (!isObject(body) || !isObject(body.state) || !(body.base === null || isObject(body.base))) {
    return Response.json({ error: "Reload the app to sync this snapshot." }, { status: 400 });
  }
  saveSnapshot(body.base, body.state);
  return Response.json({ ok: true });
}
export const PUT = save;
export const POST = save;

export async function DELETE() {
  for (const id of await listJobs()) if (safeId(id)) await deleteJob(id);
  return changeVoice(async () => {
    await purgeVoice();
    clearSnapshot();
    return Response.json({ ok: true });
  });
}
