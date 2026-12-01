import { and, asc, eq } from "drizzle-orm";
import { withUser } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };
const MAX_KEEP = 50;
const MAX_BYTES = 200_000;
const t = schema.tutorChats;

/** A finished tutor chat as the player stores it; validated loosely, size-capped. */
function valid(c: unknown): c is { at: number } {
  if (!c || typeof c !== "object") return false;
  const x = c as Record<string, unknown>;
  return typeof x.at === "number" && Number.isFinite(x.at) && x.at > 0 && Array.isArray(x.lines)
    && typeof x.t === "number" && typeof x.sceneIdx === "number" && JSON.stringify(c).length <= MAX_BYTES;
}

async function list(userId: string, videoId: string) {
  const rows = await db().select({ chat: t.chat }).from(t).where(and(eq(t.userId, userId), eq(t.videoId, videoId))).orderBy(asc(t.at));
  return rows.map((r) => r.chat);
}

/** GET /api/videos/:id/tutor/history — this user's saved tutor chats for the video, oldest first. */
export const GET = withUser<Ctx>(async (_req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  return Response.json({ chats: await list(user.id, id) });
});

/** POST {chats: TutorChat[]} — save one or more chats (re-sending the same `at` is a no-op). Keeps the latest 50. */
export const POST = withUser<Ctx>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  const b = await req.json().catch(() => ({}));
  const chats = Array.isArray(b.chats) ? b.chats.filter(valid).slice(-MAX_KEEP) : [];
  if (!id || !chats.length) return Response.json({ error: "Bad request" }, { status: 400 });
  await db().insert(t).values(chats.map((c: { at: number }) => ({ userId: user.id, videoId: id, at: Math.round(c.at), chat: c }))).onConflictDoNothing();
  const all = await db().select({ id: t.id }).from(t).where(and(eq(t.userId, user.id), eq(t.videoId, id))).orderBy(asc(t.at));
  for (const r of all.slice(0, Math.max(0, all.length - MAX_KEEP))) await db().delete(t).where(eq(t.id, r.id));
  return Response.json({ chats: await list(user.id, id) });
});

/** DELETE — clear this video's tutor history. */
export const DELETE = withUser<Ctx>(async (_req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  await db().delete(t).where(and(eq(t.userId, user.id), eq(t.videoId, id)));
  return Response.json({ ok: true });
});
