import { regenerateScene } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";

/** POST /api/videos/:id/regenerate — {idx}: new animation for one scene, same narration. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = safeId((await params).id);
  const { idx, instructions } = await req.json().catch(() => ({}));
  if (!id || !Number.isInteger(idx)) return Response.json({ error: "Bad request" }, { status: 400 });
  try { await regenerateScene(id, idx, typeof instructions === "string" ? instructions.slice(0, 1000) : undefined); return Response.json({ ok: true }, { status: 202 }); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 }); }
}
