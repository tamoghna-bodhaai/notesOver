import { deleteJob, jobState } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/videos/:id — live stage, per-scene status, script, and the file URL when done. */
export async function GET(_: Request, { params }: Ctx) {
  const id = safeId((await params).id);
  const state = id && (await jobState(id));
  return state ? Response.json(state) : Response.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_: Request, { params }: Ctx) {
  const id = safeId((await params).id);
  if (id) await deleteJob(id);
  return Response.json({ ok: true });
}
