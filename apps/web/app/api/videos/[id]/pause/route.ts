import { pauseJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";

/** POST /api/videos/:id/pause — stop generation; resume with POST /retry, which skips cached stages. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  try { await pauseJob(id); return Response.json({ ok: true }); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 }); }
}
