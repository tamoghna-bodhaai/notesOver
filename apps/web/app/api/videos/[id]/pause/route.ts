import { withUser } from "@/lib/server/auth";
import { pauseJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";

/** POST /api/videos/:id/pause */
export const POST = withUser<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  try { await pauseJob(user.id, id); return Response.json({ ok: true }, { status: 200 }); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 }); }
});
