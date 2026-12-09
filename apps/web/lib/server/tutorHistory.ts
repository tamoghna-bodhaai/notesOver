import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "./db";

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

export async function listTutorHistory(userId: string, videoId: string) {
  const rows = await db().select({ chat: t.chat }).from(t).where(and(eq(t.userId, userId), eq(t.videoId, videoId))).orderBy(asc(t.at));
  return rows.map((r) => r.chat);
}

export async function saveTutorHistory(userId: string, id: string, b: { chats?: unknown } | null) {
  const chats = Array.isArray(b?.chats) ? b.chats.filter(valid).slice(-MAX_KEEP) : [];
  if (!chats.length) return Response.json({ error: "Bad request" }, { status: 400 });
  await db().insert(t).values(chats.map((c: { at: number }) => ({ userId, videoId: id, at: Math.round(c.at), chat: c }))).onConflictDoNothing();
  const older = db().select({ id: t.id }).from(t).where(and(eq(t.userId, userId), eq(t.videoId, id))).orderBy(desc(t.at)).offset(MAX_KEEP);
  await db().delete(t).where(inArray(t.id, older));
  return Response.json({ chats: await listTutorHistory(userId, id) });
}
export async function clearTutorHistory(userId: string, id: string) {
  await db().delete(t).where(and(eq(t.userId, userId), eq(t.videoId, id)));
  return Response.json({ ok: true });
}
