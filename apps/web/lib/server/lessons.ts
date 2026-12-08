/**
 * Lessons: a teacher picks a syllabus chapter, gets its concept intros, adds worksheet problems, and batch-runs
 * the normal video pipeline over any selection of items. Every visual is an ordinary render job; a lesson only
 * groups them, orders them, reuses finished videos across users (video_cache) and solves batches together.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { chapterRef, conceptsForChapter, getSyllabus, normalizeTopics, type BoardId, type Concept } from "@notesover/curriculum";
import { db, schema } from "./db";
import { createJob, getJob, jobState, type JobRequest } from "./jobs";
import { enqueue } from "./queue";

export type LessonSettings = { length: "short" | "medium" | "deep"; style: "intuitive" | "rigorous"; narrator: string };
type ItemRow = typeof schema.lessonItems.$inferSelect;
type LessonRow = typeof schema.lessons.$inferSelect;

export class LessonError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const BOARD_LABEL: Record<string, string> = { cbse: "CBSE", cisce: "ICSE/ISC" };
const SUBJECT_LABEL: Record<string, string> = { mathematics: "Maths", science: "Science", physics: "Physics", chemistry: "Chemistry", biology: "Biology" };
/** Used for the pre-run estimate until this user has finished videos to average over. */
const DEFAULT_COST_PER_VIDEO = Number(process.env.LESSON_EST_COST_PER_VIDEO ?? 0.5);
const MAX_ITEMS = 80;
const MAX_BATCH = 30;

export function cleanSettings(s: Partial<LessonSettings> | undefined): LessonSettings {
  return {
    length: s?.length === "short" || s?.length === "deep" ? s.length : "medium",
    style: s?.style === "rigorous" ? "rigorous" : "intuitive",
    narrator: typeof s?.narrator === "string" && s.narrator ? s.narrator.slice(0, 40) : "hinglish-f",
  };
}

function findChapter(board: string, grade: number, subject: string, chapterId: string) {
  const syl = getSyllabus(board as BoardId, grade, subject);
  const chapter = syl?.units.flatMap((u) => u.chapters).find((c) => c.id === chapterId);
  return syl && chapter ? { syl, chapter } : null;
}

/** Concepts of a chapter with each concept after the ones it builds on (prerequisites within the chapter first). */
export function orderedConcepts(ref: string): Concept[] {
  const list = conceptsForChapter(ref);
  const ids = new Set(list.map((c) => c.id));
  const done = new Set<string>(), out: Concept[] = [];
  const visit = (c: Concept, stack: Set<string>) => {
    if (done.has(c.id) || stack.has(c.id)) return;
    stack.add(c.id);
    for (const p of c.prerequisites) { const pc = list.find((x) => x.id === p); if (pc && ids.has(p)) visit(pc, stack); }
    done.add(c.id); out.push(c);
  };
  for (const c of list) visit(c, new Set());
  return out;
}

/** Cache key: the same request with the same settings gives the same video. A cloned voice is personal, so it's keyed per user. */
function cacheKey(userId: string, l: Pick<LessonRow, "board" | "chapterRef">, s: LessonSettings, item: { kind: string; conceptId?: string | null; text: string; answer?: string | null }) {
  const voice = s.narrator === "clone" ? `clone:${userId}` : s.narrator;
  const what = item.kind === "concept" ? `concept:${item.conceptId}:${l.board}` : item.kind === "topic" ? `topic:${l.chapterRef}:${item.text}` : `problem:${item.text.toLowerCase().replace(/\s+/g, " ").trim()}|${(item.answer ?? "").trim()}`;
  return createHash("sha256").update(`${what}|${s.length}|${s.style}|${voice}`).digest("hex");
}

/** Same wording as the "Video" buttons on /topics, so a lesson topic and a topic video are the same request. */
const topicPrompt = (name: string, within: string | undefined, l: LessonRow, chapterName: string) =>
  `Explain "${name}" for a ${BOARD_LABEL[l.board] ?? l.board} Class ${l.grade} ${SUBJECT_LABEL[l.subject] ?? l.subject} student (chapter: ${chapterName}${within ? `, topic: ${within}` : ""}).`;

const conceptPrompt = (c: Concept, l: LessonRow, chapterName: string) =>
  `Explain "${c.name}" for a ${BOARD_LABEL[l.board] ?? l.board} Class ${l.grade} ${SUBJECT_LABEL[l.subject] ?? l.subject} student (chapter: ${chapterName}). Suggested visual: ${c.visual}`;

/* ---------------- CRUD ---------------- */

export async function listLessons(userId: string) {
  const { lessons, lessonItems, renderJobs } = schema;
  const rows = await db().select({
    id: lessons.id,
    title: lessons.title,
    board: lessons.board,
    grade: lessons.grade,
    subject: lessons.subject,
    updatedAt: lessons.updatedAt,
    items: sql<number>`count(${lessonItems.id})::int`,
    generated: sql<number>`count(${lessonItems.videoId})::int`,
    // Match stateOf: local jobs must be done, while shared cache hits only need a finished file.
    ready: sql<number>`count(${renderJobs.finalKey}) filter (
      where ${renderJobs.state} = 'done' or ${renderJobs.userId} <> ${lessons.userId}
    )::int`,
  })
    .from(lessons)
    .leftJoin(lessonItems, eq(lessonItems.lessonId, lessons.id))
    .leftJoin(renderJobs, and(eq(renderJobs.userId, lessonItems.videoUserId), eq(renderJobs.videoId, lessonItems.videoId)))
    .where(eq(lessons.userId, userId))
    .groupBy(lessons.id)
    .orderBy(desc(lessons.updatedAt), desc(lessons.id));
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.getTime() }));
}

export type Selection = { kind: "topic"; name: string; within?: string } | { kind: "concept"; conceptId: string };

export async function createLesson(userId: string, b: { board: string; grade: number; subject: string; chapterId: string; title?: string; settings?: Partial<LessonSettings>; selection?: Selection[] }) {
  const found = findChapter(b.board, b.grade, b.subject, b.chapterId);
  if (!found) throw new LessonError("Pick a chapter from the syllabus.");
  const ref = chapterRef(found.syl, found.chapter.id);
  const settings = cleanSettings(b.settings);
  const [lesson] = await db().insert(schema.lessons).values({
    userId, board: b.board, grade: b.grade, subject: b.subject, chapterId: b.chapterId, chapterRef: ref,
    title: (b.title?.trim() || found.chapter.name).slice(0, 120), settings,
  }).returning();
  // Items follow the syllabus: each topic, then its picked subtopics, then the chapter's concept visuals in prerequisite order.
  // With no selection, the whole chapter is used (every topic and every concept visual).
  const sel = Array.isArray(b.selection) ? b.selection : null;
  const topics = normalizeTopics(found.chapter.topics);
  const concepts = orderedConcepts(ref);
  const rows: { kind: string; conceptId?: string; text: string }[] = [];
  for (const t of topics) {
    if (!sel || sel.some((x) => x.kind === "topic" && x.name === t.name && !x.within)) rows.push({ kind: "topic", text: topicPrompt(t.name, undefined, lesson, found.chapter.name) });
    for (const sub of t.subtopics) {
      if (sel?.some((x) => x.kind === "topic" && x.name === sub && x.within === t.name)) rows.push({ kind: "topic", text: topicPrompt(sub, t.name, lesson, found.chapter.name) });
    }
  }
  for (const c of concepts) {
    if (!sel || sel.some((x) => x.kind === "concept" && x.conceptId === c.id)) rows.push({ kind: "concept", conceptId: c.id, text: conceptPrompt(c, lesson, found.chapter.name) });
  }
  if (sel && !rows.length) { await db().delete(schema.lessons).where(eq(schema.lessons.id, lesson.id)); throw new LessonError("Tick at least one topic, subtopic or visual from this chapter."); }
  if (rows.length > MAX_ITEMS) { await db().delete(schema.lessons).where(eq(schema.lessons.id, lesson.id)); throw new LessonError(`A lesson holds up to ${MAX_ITEMS} items. Tick fewer topics.`); }
  if (rows.length) {
    await db().insert(schema.lessonItems).values(rows.map((r, pos) => ({ lessonId: lesson.id, userId, pos, ...r, cacheKey: cacheKey(userId, lesson, settings, r) })));
  }
  return lesson.id;
}

async function ownLesson(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new LessonError("Lesson not found", 404);
  const [l] = await db().select().from(schema.lessons).where(and(eq(schema.lessons.id, id), eq(schema.lessons.userId, userId))).limit(1);
  if (!l) throw new LessonError("Lesson not found", 404);
  return l;
}

const items = (lessonId: string) => db().select().from(schema.lessonItems).where(eq(schema.lessonItems.lessonId, lessonId)).orderBy(asc(schema.lessonItems.pos), asc(schema.lessonItems.createdAt));
const touch = (id: string) => db().update(schema.lessons).set({ updatedAt: new Date() }).where(eq(schema.lessons.id, id));

export async function updateLesson(userId: string, id: string, b: { title?: string; settings?: Partial<LessonSettings>; budget?: number | null; order?: string[] }) {
  const l = await ownLesson(userId, id);
  const set: Partial<typeof schema.lessons.$inferInsert> = { updatedAt: new Date() };
  if (typeof b.title === "string" && b.title.trim()) set.title = b.title.trim().slice(0, 120);
  if (b.budget === null || (typeof b.budget === "number" && b.budget > 0)) set.budget = b.budget;
  if (b.settings) {
    set.settings = cleanSettings({ ...(l.settings as LessonSettings), ...b.settings });
    // Settings are part of every cache key: rekey items that have no video yet.
    for (const it of await items(id)) {
      if (!it.videoId) await db().update(schema.lessonItems).set({ cacheKey: cacheKey(userId, l, set.settings as LessonSettings, it) }).where(eq(schema.lessonItems.id, it.id));
    }
  }
  await db().update(schema.lessons).set(set).where(eq(schema.lessons.id, id));
  if (Array.isArray(b.order)) {
    const cur = await items(id);
    const ids = b.order.filter((x) => cur.some((c) => c.id === x));
    const rest = cur.filter((c) => !ids.includes(c.id)).map((c) => c.id);
    await Promise.all([...ids, ...rest].map((itemId, pos) => db().update(schema.lessonItems).set({ pos }).where(and(eq(schema.lessonItems.id, itemId), eq(schema.lessonItems.lessonId, id)))));
  }
}

export async function deleteLesson(userId: string, id: string) {
  await ownLesson(userId, id);
  // Videos stay in the teacher's library; only the grouping goes.
  await db().delete(schema.lessons).where(eq(schema.lessons.id, id));
}

/** "Delete all my data": every lesson this user owns, with its items and student share links. */
export async function deleteAllLessons(userId: string) {
  await db().delete(schema.lessons).where(eq(schema.lessons.userId, userId));
}

export async function addProblems(userId: string, id: string, problems: { text: string; answer?: string; solution?: string }[]) {
  const l = await ownLesson(userId, id);
  const cur = await items(id);
  const clean = problems
    .filter((p) => typeof p?.text === "string" && p.text.trim() && p.text.length <= 60_000)
    .map((p) => ({ text: p.text.trim(), answer: typeof p.answer === "string" && p.answer.trim() ? p.answer.trim() : null, solution: typeof p.solution === "string" && p.solution.trim() ? p.solution.trim().slice(0, 60_000) : null }));
  if (!clean.length) throw new LessonError("No problems to add.");
  if (cur.length + clean.length > MAX_ITEMS) throw new LessonError(`A lesson holds up to ${MAX_ITEMS} items. Start a second lesson for the rest.`);
  const start = cur.reduce((m, c) => Math.max(m, c.pos + 1), 0);
  const s = l.settings as LessonSettings;
  await db().insert(schema.lessonItems).values(clean.map((p, i) => ({ lessonId: id, userId, pos: start + i, kind: "problem", ...p, cacheKey: cacheKey(userId, l, s, { kind: "problem", ...p }) })));
  await touch(id);
}

export async function updateItem(userId: string, lessonId: string, itemId: string, b: { text?: string; answer?: string | null; solution?: string | null }) {
  const l = await ownLesson(userId, lessonId);
  const [it] = await db().select().from(schema.lessonItems).where(and(eq(schema.lessonItems.id, itemId), eq(schema.lessonItems.lessonId, lessonId))).limit(1);
  if (!it) throw new LessonError("Item not found", 404);
  if (it.kind !== "problem") throw new LessonError("Syllabus topics and concept visuals can't be edited; remove them instead.");
  const next = {
    text: typeof b.text === "string" && b.text.trim() ? b.text.trim().slice(0, 60_000) : it.text,
    answer: b.answer === undefined ? it.answer : (b.answer?.trim() || null),
    solution: b.solution === undefined ? it.solution : (b.solution?.trim().slice(0, 60_000) || null),
  };
  const changed = next.text !== it.text || next.answer !== it.answer || next.solution !== it.solution;
  // An edited problem needs a new video; the old one stays in the library.
  await db().update(schema.lessonItems).set({ ...next, ...(changed ? { videoId: null, videoUserId: null } : {}), cacheKey: cacheKey(userId, l, l.settings as LessonSettings, { kind: "problem", ...next }), updatedAt: new Date() })
    .where(eq(schema.lessonItems.id, itemId));
  await touch(lessonId);
}

export async function deleteItem(userId: string, lessonId: string, itemId: string) {
  await ownLesson(userId, lessonId);
  await db().delete(schema.lessonItems).where(and(eq(schema.lessonItems.id, itemId), eq(schema.lessonItems.lessonId, lessonId)));
  await touch(lessonId);
}

/* ---------------- state ---------------- */

type ItemState = { status: "idle" | "running" | "paused" | "failed" | "done"; stage?: string; subStatus?: string; error?: string; title?: string; cost?: number; cached?: boolean };

async function stateOf(userId: string, it: ItemRow): Promise<ItemState> {
  if (!it.videoId || !it.videoUserId) return { status: "idle" };
  if (it.videoUserId !== userId) {
    const job = await getJob(it.videoUserId, it.videoId);
    return job?.finalKey ? { status: "done", cached: true, title: (job.script as { title?: string } | null)?.title, cost: 0 } : { status: "idle" };
  }
  const st = await jobState(userId, it.videoId);
  if (!st) return { status: "idle" };
  if (st.status === "done") {
    // Publish finished videos to the shared cache (first one wins).
    await db().insert(schema.videoCache).values({ cacheKey: it.cacheKey, userId, videoId: it.videoId }).onConflictDoNothing().catch(() => {});
  }
  return { status: st.status as ItemState["status"], stage: st.stage, subStatus: st.subStatus, error: st.error, title: st.title, cost: st.cost.total };
}

export async function lessonState(userId: string, id: string) {
  const l = await ownLesson(userId, id);
  const rows = await items(id);
  const found = findChapter(l.board, l.grade, l.subject, l.chapterId);
  const out = await Promise.all(rows.map(async (it) => ({
    id: it.id, kind: it.kind, conceptId: it.conceptId, text: it.text, answer: it.answer, solution: it.solution, pos: it.pos,
    videoId: it.videoUserId === userId ? it.videoId : null, ...(await stateOf(userId, it)),
  })));
  const spent = out.reduce((a, x) => a + (x.cost ?? 0), 0);
  return {
    id: l.id, title: l.title, board: l.board, grade: l.grade, subject: l.subject, chapterId: l.chapterId,
    chapterName: found?.chapter.name ?? l.chapterId, settings: l.settings as LessonSettings, budget: l.budget, shareToken: l.shareToken,
    spent, costPerVideo: await costPerVideo(userId), items: out,
  };
}

/** The user's average cost per finished video, for estimates. */
async function costPerVideo(userId: string) {
  const [r] = await db().select({ avg: sql<number | null>`avg(t.total)` }).from(sql`(
    select sum(${schema.videoCosts.cost}) as total from ${schema.videoCosts}
    join ${schema.renderJobs} on ${schema.renderJobs.userId} = ${schema.videoCosts.userId} and ${schema.renderJobs.videoId} = ${schema.videoCosts.videoId}
    where ${schema.videoCosts.userId} = ${userId} and ${schema.renderJobs.state} = 'done'
    group by ${schema.videoCosts.videoId} order by max(${schema.videoCosts.at}) desc limit 50) t`);
  return r?.avg ? Number(r.avg) : DEFAULT_COST_PER_VIDEO;
}

/** The render jobs this user's lessons point at, for the SSE fan-out. */
export async function lessonVideoIds(userId: string, id: string) {
  await ownLesson(userId, id);
  const rows = await db().select({ v: schema.lessonItems.videoId }).from(schema.lessonItems)
    .where(and(eq(schema.lessonItems.lessonId, id), eq(schema.lessonItems.videoUserId, userId), isNotNull(schema.lessonItems.videoId)));
  return rows.map((r) => r.v!);
}

/* ---------------- batch run ---------------- */

/**
 * Generate a selection of items as one batch. Items with a cached video are linked to it at no cost; items
 * already done or running are skipped; the rest become render jobs tagged with the batch id. Two or more
 * problems are solved together by one batch-solve job, which then enqueues each video's plan job.
 */
export async function generateBatch(userId: string, id: string, itemIds: string[], opts: { force?: boolean } = {}) {
  const l = await ownLesson(userId, id);
  const s = l.settings as LessonSettings;
  const all = await items(id);
  const picked = all.filter((it) => itemIds.includes(it.id));
  if (!picked.length) throw new LessonError("Select at least one item to generate.");
  if (picked.length > MAX_BATCH) throw new LessonError(`Run up to ${MAX_BATCH} items per batch.`);

  const result = { batchId: "", started: 0, cached: 0, skipped: 0 };
  const todo: ItemRow[] = [];
  for (const it of picked) {
    const st = await stateOf(userId, it);
    if (st.status === "running" || st.status === "paused" || (st.status === "done" && !opts.force)) { result.skipped++; continue; }
    if (!opts.force) {
      const [hit] = await db().select().from(schema.videoCache).where(eq(schema.videoCache.cacheKey, it.cacheKey)).limit(1);
      if (hit && (await getJob(hit.userId, hit.videoId))?.finalKey) {
        await db().update(schema.lessonItems).set({ videoUserId: hit.userId, videoId: hit.videoId, updatedAt: new Date() }).where(eq(schema.lessonItems.id, it.id));
        result.cached++; continue;
      }
    }
    todo.push(it);
  }
  if (!todo.length) return result;

  if (l.budget) {
    const spent = (await lessonState(userId, id)).spent;
    const est = todo.length * (await costPerVideo(userId));
    if (spent + est > l.budget) throw new LessonError(`This batch is estimated at $${est.toFixed(2)}, which would take the lesson past its $${l.budget.toFixed(2)} budget ($${spent.toFixed(2)} spent). Raise the budget or select fewer items.`, 402);
  }

  const batchId = randomUUID().replace(/-/g, "").slice(0, 16);
  result.batchId = batchId;
  const problems = todo.filter((it) => it.kind === "problem");
  const batchSolve = problems.length >= 2;
  const members: { videoId: string; attempt: string }[] = [];
  for (const it of todo) {
    const videoId = `l${randomBytes(9).toString("base64url").replace(/[^a-z0-9]/gi, "").slice(0, 11).toLowerCase()}`;
    const req: JobRequest = { problem: it.text, answer: it.answer ?? undefined, solution: it.solution ?? undefined, length: s.length, style: s.style, narrator: s.narrator, review: false };
    const defer = batchSolve && it.kind === "problem";
    const attempt = await createJob(userId, videoId, req, { batchId, defer });
    await db().update(schema.lessonItems).set({ videoUserId: userId, videoId, updatedAt: new Date() }).where(eq(schema.lessonItems.id, it.id));
    if (defer) members.push({ videoId, attempt });
    result.started++;
  }
  if (members.length) await enqueue({ kind: "batch-solve", userId, videoId: batchId, attempt: batchId, videos: members });
  await touch(id);
  return result;
}

/* ---------------- sharing ---------------- */

export async function setSharing(userId: string, id: string, on: boolean) {
  await ownLesson(userId, id);
  const token = on ? randomBytes(18).toString("base64url") : null;
  await db().update(schema.lessons).set({ shareToken: token, updatedAt: new Date() }).where(eq(schema.lessons.id, id));
  return token;
}

/** Read-only view for students: finished items only. */
export async function sharedLesson(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [l] = await db().select().from(schema.lessons).where(eq(schema.lessons.shareToken, token)).limit(1);
  if (!l) return null;
  const rows = await items(l.id);
  const out = [];
  for (const it of rows) {
    if (!it.videoId || !it.videoUserId) continue;
    const job = await getJob(it.videoUserId, it.videoId);
    if (!job?.finalKey) continue;
    out.push({ id: it.id, kind: it.kind, text: it.text, title: (job.script as { title?: string } | null)?.title ?? "" });
  }
  const found = findChapter(l.board, l.grade, l.subject, l.chapterId);
  return { title: l.title, board: l.board, grade: l.grade, subject: l.subject, chapterName: found?.chapter.name ?? "", items: out };
}

/** Storage key of an item's final video, for the teacher (lessonId) or a share link (token). */
export async function itemVideoKey(where: { userId: string; lessonId: string } | { token: string }, itemId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) return null;
  let lessonId: string;
  if ("token" in where) {
    const [l] = await db().select({ id: schema.lessons.id }).from(schema.lessons).where(eq(schema.lessons.shareToken, where.token)).limit(1);
    if (!l) return null;
    lessonId = l.id;
  } else {
    lessonId = (await ownLesson(where.userId, where.lessonId)).id;
  }
  const [it] = await db().select().from(schema.lessonItems).where(and(eq(schema.lessonItems.id, itemId), eq(schema.lessonItems.lessonId, lessonId))).limit(1);
  if (!it?.videoId || !it.videoUserId) return null;
  return (await getJob(it.videoUserId, it.videoId))?.finalKey ?? null;
}
