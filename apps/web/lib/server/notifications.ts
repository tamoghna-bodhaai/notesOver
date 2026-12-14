/**
 * In-app notifications (the bell, and the popup on next visit). Two sources, one inbox:
 *  - notifications: video outcomes recorded server-side, so a teacher who closed the tab still hears that a
 *    video finished, failed, or was resumed by an admin;
 *  - announcements: messages admins send to everyone, one organization, or chosen users, shown between their dates.
 * Items are "personal" (about this user: videos, messages sent to them by name) or "general" (sitewide / org updates).
 */
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { STUDENT_HOME } from "../studentLinks";

export type NotificationKind = "video_ready" | "video_failed" | "video_resumed" | PeopleNotificationKind;
export type PeopleNotificationKind = "enrollment_request" | "enrollment_accepted" | "lesson_assigned" | "exercise_published";
export type AnnouncementKind = "update" | "feature" | "maintenance" | "important";
export type InboxItem = {
  /** "n:<id>" for a notification, "a:<id>" for an announcement. */
  id: string;
  kind: NotificationKind | `announcement_${AnnouncementKind}`;
  category: "personal" | "general";
  title: string; body: string | null; href: string | null; videoId: string | null;
  /** When it happened, or the announcement's start date. */
  createdAt: string;
  endsAt: string | null;
  readAt: string | null;
  /** Organization name for org-wide announcements. */
  from: string | null;
};

/** Popups on login only cover the last week: older items stay in the inbox without interrupting. */
const POPUP_WINDOW = sql`now() - interval '7 days'`;

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A video's display name: the script title, else the start of the problem text. */
export async function videoTitle(userId: string, videoId: string) {
  const [row] = await db().select({ title: sql<string | null>`coalesce(${schema.renderJobs.script}->>'title', ${schema.renderJobs.request}->>'problem')` })
    .from(schema.renderJobs).where(and(eq(schema.renderJobs.userId, userId), eq(schema.renderJobs.videoId, videoId))).limit(1);
  return short((row?.title ?? "").replace(/\s+/g, " ").trim() || "Your video", 80);
}

/** Record a video outcome for the user. `delivered` skips the popup (inbox only). */
export async function notifyVideo(userId: string, videoId: string, kind: "video_ready" | "video_failed" | "video_resumed", opts: { error?: string | null; delivered?: boolean } = {}) {
  const name = await videoTitle(userId, videoId);
  const text = {
    video_ready: { title: `“${name}” is ready`, body: "Your video finished generating." },
    video_failed: { title: `“${name}” stopped`, body: opts.error ? short(opts.error, 200) : "Open it to try again." },
    video_resumed: { title: `We're retrying “${name}”`, body: "An admin restarted this video. You'll get a notification when it's ready. It doesn't use a credit." },
  }[kind];
  const [u] = await db().select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  await db().insert(schema.notifications).values({
    userId, videoId, kind, ...text, href: `${u?.role === "student" ? STUDENT_HOME : ""}/videos/${videoId}`, deliveredAt: opts.delivered ? new Date() : null,
  });
}

/** Something between a teacher and a student (a request, an assignment). One row per person, shown in their bell. */
export async function notifyPeople(userIds: string[], n: { kind: PeopleNotificationKind; title: string; body?: string; href: string }) {
  if (!userIds.length) return;
  await db().insert(schema.notifications).values(userIds.map((userId) => ({ userId, kind: n.kind, title: short(n.title, 120), body: n.body, href: n.href })));
}

/** Announcements this user should see right now: live, and addressed to everyone, one of their orgs, or them. */
const visibleAnnouncements = (userId: string) => sql`
  a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
  and (a.audience = 'users' or a.role_filter = 'all'
    or a.role_filter = (select case when role = 'student' then 'student' else 'teacher' end from users where id = ${userId}::uuid))
  and (a.audience = 'all'
    or (a.audience = 'org' and a.org_id in (select org_id from org_members where user_id = ${userId}::uuid))
    or (a.audience = 'users' and ${userId}::uuid = any(a.user_ids)))`;

type AnnRow = { id: string; kind: string; title: string; body: string | null; href: string | null; audience: string; starts_at: string; ends_at: string | null; org_name: string | null; delivered_at: string | null; read_at: string | null };

const fromNotification = (r: typeof schema.notifications.$inferSelect): InboxItem => ({
  id: `n:${r.id}`, kind: r.kind as NotificationKind, category: "personal", title: r.title, body: r.body, href: r.href, videoId: r.videoId,
  createdAt: r.createdAt.toISOString(), endsAt: null, readAt: r.readAt?.toISOString() ?? null, from: null,
});
const fromAnnouncement = (r: AnnRow): InboxItem => ({
  id: `a:${r.id}`, kind: `announcement_${r.kind as AnnouncementKind}`, category: r.audience === "users" ? "personal" : "general",
  title: r.title, body: r.body, href: r.href, videoId: null, createdAt: new Date(r.starts_at).toISOString(),
  endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null, readAt: r.read_at ? new Date(r.read_at).toISOString() : null,
  from: r.audience === "org" ? r.org_name : null,
});

/** The inbox: newest first, the unread count, and the popups not yet shown (which are then marked shown). */
export async function inbox(userId: string, limit = 40) {
  const t = schema.notifications;
  const notes = await db().select().from(t).where(eq(t.userId, userId)).orderBy(desc(t.createdAt)).limit(limit);
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(t).where(and(eq(t.userId, userId), isNull(t.readAt)));
  const freshNotes = await db().update(t).set({ deliveredAt: new Date() })
    .where(and(eq(t.userId, userId), isNull(t.deliveredAt), gte(t.createdAt, POPUP_WINDOW))).returning();
  await db().update(t).set({ deliveredAt: new Date() }).where(and(eq(t.userId, userId), isNull(t.deliveredAt)));

  const anns = (await db().execute(sql`
    select a.id, a.kind, a.title, a.body, a.href, a.audience, a.starts_at, a.ends_at, o.name as org_name, r.delivered_at, r.read_at
    from announcements a left join organizations o on o.id = a.org_id
    left join announcement_reads r on r.announcement_id = a.id and r.user_id = ${userId}::uuid
    where ${visibleAnnouncements(userId)} order by a.starts_at desc limit 50`)).rows as AnnRow[];
  // Mark the new ones shown; only announcements that started in the last week pop up.
  const undelivered = anns.filter((a) => !a.delivered_at);
  if (undelivered.length) {
    await db().insert(schema.announcementReads).values(undelivered.map((a) => ({ announcementId: Number(a.id), userId, deliveredAt: new Date() })))
      .onConflictDoUpdate({ target: [schema.announcementReads.announcementId, schema.announcementReads.userId], set: { deliveredAt: new Date() } });
  }
  const weekAgo = Date.now() - 7 * 86400_000;
  const freshAnns = undelivered.filter((a) => new Date(a.starts_at).getTime() >= weekAgo);

  const items = [...notes.map(fromNotification), ...anns.map(fromAnnouncement)]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  return {
    notifications: items,
    unread: n + anns.filter((a) => !a.read_at).length,
    popups: [...freshAnns.map(fromAnnouncement), ...freshNotes.map(fromNotification)].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

/** Mark items read by inbox id ("n:12", "a:3"), or everything. */
export async function markRead(userId: string, ids: string[] | "all") {
  const t = schema.notifications;
  const noteIds = ids === "all" ? null : ids.filter((i) => i.startsWith("n:")).map((i) => Number(i.slice(2))).filter(Number.isInteger).slice(0, 200);
  const annIds = ids === "all" ? null : ids.filter((i) => i.startsWith("a:")).map((i) => Number(i.slice(2))).filter(Number.isInteger).slice(0, 200);
  if (noteIds === null) await db().update(t).set({ readAt: new Date() }).where(and(eq(t.userId, userId), isNull(t.readAt)));
  else if (noteIds.length) await db().update(t).set({ readAt: new Date() }).where(and(eq(t.userId, userId), inArray(t.id, noteIds), isNull(t.readAt)));
  // Announcements: only ones this user can actually see.
  const visible = (await db().execute(sql`select a.id from announcements a where ${visibleAnnouncements(userId)}
    ${annIds === null ? sql`` : annIds.length ? sql`and a.id in (${sql.join(annIds.map((i) => sql`${i}`), sql`, `)})` : sql`and false`}`)).rows as { id: string }[];
  if (visible.length) {
    await db().insert(schema.announcementReads).values(visible.map((a) => ({ announcementId: Number(a.id), userId, deliveredAt: new Date(), readAt: new Date() })))
      .onConflictDoUpdate({ target: [schema.announcementReads.announcementId, schema.announcementReads.userId], set: { readAt: sql`coalesce(${schema.announcementReads.readAt}, now())` } });
  }
}
