import { and, eq, isNull } from "drizzle-orm";
import { withUser } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";
import { safeId } from "@/lib/server/paths";
import { logUsage, MAX_SESSION_SECONDS } from "@/lib/server/tutor";

export const runtime = "nodejs";

const SID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Generous ceiling for one capped session (audio is ~25-32 tokens/s each way).
const MAX_TOKENS = MAX_SESSION_SECONDS * 200;

/** POST /api/videos/:id/tutor/usage {sid, tokensIn, tokensOut} — record a finished tutor session, once, in the cost ledger. */
export const POST = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  const b = await req.json().catch(() => ({}));
  if (!id || typeof b.sid !== "string" || !SID.test(b.sid)) return Response.json({ error: "Bad request" }, { status: 400 });
  // Marking the session reported claims it: a second report (or one for a session we never minted) is rejected.
  const s = schema.tutorSessions;
  const claimed = await db().update(s).set({ reportedAt: new Date() })
    .where(and(eq(s.id, b.sid), eq(s.userId, user.id), eq(s.videoId, id), isNull(s.reportedAt))).returning({ id: s.id });
  if (!claimed.length) return Response.json({ error: "Unknown or already reported session" }, { status: 409 });
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), MAX_TOKENS) : 0);
  const tin = n(b.tokensIn), tout = n(b.tokensOut);
  if (tin || tout) await logUsage(user.id, id, tin, tout).catch(() => {});
  return Response.json({ ok: true });
});
