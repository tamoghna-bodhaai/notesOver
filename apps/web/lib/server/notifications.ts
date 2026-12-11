/**
 * In-app notifications (the bell, and the popup on next visit). Video outcomes are recorded server-side so a
 * teacher who closed the tab still hears that a video finished, failed, or was resumed by an admin.
 */
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "./db";

export type NotificationKind = "video_ready" | "video_failed" | "video_resumed";
export type NotificationRow = {
  id: number; kind: NotificationKind; title: string; body: string | null; href: string | null;
  videoId: string | null; createdAt: string; readAt: string | null;
};

/** Popups on login only cover the last week: older outcomes stay in the inbox without interrupting. */
const POPUP_WINDOW = sql`now() - interval '7 days'`;

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A video's display name: the script title, else the start of the problem text. */
export async function videoTitle(userId: string, videoId: string) {
  const [row] = await db().select({ title: sql<string | null>`coalesce(${schema.renderJobs.script}->>'title', ${schema.renderJobs.request}->>'problem')` })
    .from(schema.renderJobs).where(and(eq(schema.renderJobs.userId, userId), eq(schema.renderJobs.videoId, videoId))).limit(1);
  return short((row?.title ?? "").replace(/\s+/g, " ").trim() || "Your video", 80);
}

/** Record a video outcome for the user. `delivered` skips the popup (inbox only). */
export async function notifyVideo(userId: string, videoId: string, kind: NotificationKind, opts: { error?: string | null; delivered?: boolean } = {}) {
  const name = await videoTitle(userId, videoId);
  const text = {
    video_ready: { title: `“${name}” is ready`, body: "Your video finished generating." },
    video_failed: { title: `“${name}” stopped`, body: opts.error ? short(opts.error, 200) : "Open it to try again." },
    video_resumed: { title: `We're retrying “${name}”`, body: "An admin restarted this video. You'll get a notification when it's ready. It doesn't use a credit." },
  }[kind];
  await db().insert(schema.notifications).values({
    userId, videoId, kind, ...text, href: `/videos/${videoId}`, deliveredAt: opts.delivered ? new Date() : null,
  });
}

const toRow = (r: typeof schema.notifications.$inferSelect): NotificationRow => ({
  id: r.id, kind: r.kind as NotificationKind, title: r.title, body: r.body, href: r.href, videoId: r.videoId,
  createdAt: r.createdAt.toISOString(), readAt: r.readAt?.toISOString() ?? null,
});

/** The inbox: newest first, plus the unread count, plus the popups not yet shown (which are then marked shown). */
export async function inbox(userId: string, limit = 30) {
  const t = schema.notifications;
  const rows = await db().select().from(t).where(eq(t.userId, userId)).orderBy(desc(t.createdAt)).limit(limit);
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(t).where(and(eq(t.userId, userId), isNull(t.readAt)));
  const fresh = await db().update(t).set({ deliveredAt: new Date() })
    .where(and(eq(t.userId, userId), isNull(t.deliveredAt), gte(t.createdAt, POPUP_WINDOW)))
    .returning();
  // Anything older than the popup window is never shown as a popup.
  await db().update(t).set({ deliveredAt: new Date() }).where(and(eq(t.userId, userId), isNull(t.deliveredAt)));
  return {
    notifications: rows.map(toRow),
    unread: n,
    popups: fresh.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(toRow),
  };
}

export async function markRead(userId: string, ids: number[] | "all") {
  const t = schema.notifications;
  const cond = ids === "all" ? and(eq(t.userId, userId), isNull(t.readAt)) : and(eq(t.userId, userId), inArray(t.id, ids.slice(0, 200)), isNull(t.readAt));
  await db().update(t).set({ readAt: new Date() }).where(cond);
}
