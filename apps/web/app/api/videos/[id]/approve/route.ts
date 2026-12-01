import { withUser } from "@/lib/server/auth";
import { approveJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";
export const maxDuration = 120;

export const POST = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  let scenes: unknown;
  try {
    const body = await req.text();
    scenes = body.trim() ? JSON.parse(body)?.scenes : undefined;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    await approveJob(user.id, id, scenes);
    return Response.json({ ok: true }, { status: 202 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 });
  }
});
