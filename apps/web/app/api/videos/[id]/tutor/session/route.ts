import { safeId } from "@/lib/server/paths";
import { buildInstruction, hasGeminiKey, LIVE_MODEL, MAX_SESSION_SECONDS, mintToken } from "@/lib/server/tutor";

export const runtime = "nodejs";

/** POST /api/videos/:id/tutor/session {sceneIdx, t} — mint a single-use Gemini Live token grounded in this video. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  if (!hasGeminiKey()) return Response.json({ error: "GEMINI_API_KEY is not set on the server." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const sceneIdx = Number.isInteger(body.sceneIdx) && body.sceneIdx >= 0 ? body.sceneIdx : 0;
  const t = typeof body.t === "number" && body.t >= 0 ? body.t : 0;
  try {
    const { text, voice } = await buildInstruction(id, sceneIdx, t);
    const token = await mintToken(text, voice);
    return Response.json({ token, model: LIVE_MODEL, maxSeconds: MAX_SESSION_SECONDS });
  } catch (e) {
    console.error("[tutor] session failed:", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
