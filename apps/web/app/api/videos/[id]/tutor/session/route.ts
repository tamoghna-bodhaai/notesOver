import { randomUUID } from "node:crypto";
import { withUser } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";
import { getJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";
import { rateLimit } from "@/lib/server/queue";
import { buildInstruction, hasGeminiKey, LIVE_MODEL, MAX_SESSION_SECONDS, mintToken } from "@/lib/server/tutor";

export const runtime = "nodejs";

/** POST /api/videos/:id/tutor/session {sceneIdx, t} — mint a single-use Gemini Live token grounded in this video. */
export const POST = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id || !(await getJob(user.id, id))) return Response.json({ error: "Not found" }, { status: 404 });
  if (!hasGeminiKey()) return Response.json({ error: "GEMINI_API_KEY is not set on the server." }, { status: 503 });
  if (!(await rateLimit(user.id, "tutor", 30, 3600))) return Response.json({ error: "Too many tutor sessions this hour." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const sceneIdx = Number.isInteger(body.sceneIdx) && body.sceneIdx >= 0 ? body.sceneIdx : 0;
  const t = typeof body.t === "number" && body.t >= 0 ? body.t : 0;
  try {
    const { text, voice } = await buildInstruction(user.id, id, sceneIdx, t);
    const token = await mintToken(text, voice);
    // One usage report is accepted per minted session (see ../usage), so the browser can't inflate the ledger.
    const sid = randomUUID();
    await db().insert(schema.tutorSessions).values({ id: sid, userId: user.id, videoId: id });
    return Response.json({ token, sid, model: LIVE_MODEL, maxSeconds: MAX_SESSION_SECONDS });
  } catch (e) {
    console.error("[tutor] session failed:", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
});
