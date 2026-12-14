/**
 * Study: a student works through their own syllabus, topic by topic. Each chapter they touch is a private lesson row
 * (kind "study") owned by the student, created the first time they do something in it. So videos, the shared video
 * cache, practice and the tutor all run on the lesson engine, and browsing the syllabus writes nothing.
 */
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { PRESETS } from "../presets";
import {
  DIFFICULTIES, PRACTICE_SIZES, isStudyVoice, playedPercent, practiceCounts, practiceGuidance, studyPath, topicDone, trackOf,
  type Difficulty, type StudyStatus, type TopicView, type UnitView,
} from "../study";
import { accountLessonToken } from "../studentLinks";
import type { StudentProgress } from "../studentPractice";
import type { User } from "./auth";
import { db, schema } from "./db";
import { cacheKey, cleanSettings, generateBatch, generateExercise, lessonItemRows, LessonError, stateOf, suggestWorkedExamples, updateLesson, type ItemRow, type LessonRow, type LessonSettings } from "./lessons";
import { hasKey } from "./openrouter";
import { rateLimit, redis } from "./queue";
import { workerStatus } from "./renderer";
import { describeStudentQuestion } from "./studentAnswers";
import { getStudentProgress } from "./studentProgress";
import { chaptersOf, findStudyChapter, trackById, unitsOf, type StudyChapter, type StudyTrack, type Unit } from "./studySyllabus";

const l = schema.lessons, it = schema.lessonItems;
const chapterKey = (c: { chapterRef: string; chapterId: string }) => `${c.chapterRef}|${c.chapterId}`;
const isStudy = (userId: string) => and(eq(l.userId, userId), eq(l.kind, "study"));
const topicRows = (rows: ItemRow[]) => new Map(rows.filter((r) => r.kind === "topic").map((r) => [r.text, r]));

/* ---------------- reading ---------------- */

async function studyLesson(userId: string, chapter: StudyChapter) {
  const [row] = await db().select().from(l).where(and(isStudy(userId), eq(l.chapterRef, chapter.lesson.chapterRef), eq(l.chapterId, chapter.lesson.chapterId))).limit(1);
  return row ?? null;
}

/** A new chapter starts with the voice used last. */
async function lastVoice(userId: string) {
  const [row] = await db().select({ settings: l.settings }).from(l).where(isStudy(userId)).orderBy(desc(l.updatedAt)).limit(1);
  const voice = (row?.settings as LessonSettings | undefined)?.narrator;
  return isStudyVoice(voice) ? voice : undefined;
}
const settingsFor = async (userId: string, lesson: LessonRow | null) => lesson ? (lesson.settings as LessonSettings) : cleanSettings({ narrator: await lastVoice(userId) });

/** Which of these topics already have a finished video that anyone made with the same settings. */
async function readyMade(userId: string, chapter: StudyChapter, settings: LessonSettings, units: Unit[]) {
  if (!units.length) return new Set<string>();
  const byKey = new Map(units.map((u) => [cacheKey(userId, chapter.lesson, settings, { kind: "topic", text: u.text }), u.text]));
  const c = schema.videoCache, j = schema.renderJobs;
  const hits = await db().select({ key: c.cacheKey }).from(c)
    .innerJoin(j, and(eq(j.userId, c.userId), eq(j.videoId, c.videoId), isNotNull(j.finalKey))).where(inArray(c.cacheKey, [...byKey.keys()]));
  return new Set(hits.map((h) => byKey.get(h.key)!));
}

/** Right answers among the questions that can be checked, for the set the topic has now. */
function practiceScore(rows: ItemRow[], topic: ItemRow | undefined, progress: StudentProgress) {
  const at = topic?.exercisePublishedAt;
  if (!topic || !at) return null;
  const questions = rows.filter((r) => r.exerciseFor === topic.id);
  const checkable = questions.filter((q) => describeStudentQuestion(q, at).practice.format !== "written");
  const answered = questions.filter((q) => progress.responses?.[q.id]?.revision === at.toISOString() && progress.responses[q.id].answer.trim());
  if (!answered.length) return null;
  return { correct: checkable.filter((q) => progress.responses?.[q.id]?.revision === at.toISOString() && progress.responses[q.id].feedback === "correct").length, total: checkable.length };
}

/** Every chapter of a track with how many topics are done, from the chapters the student has started. */
export async function trackProgress(userId: string, track: StudyTrack) {
  const refs = [...new Set(track.subjects.flatMap(chaptersOf).map((c) => c.lesson.chapterRef))];
  const p = schema.studentLessonProgress;
  const rows = refs.length ? await db().select({ chapterRef: l.chapterRef, chapterId: l.chapterId, itemId: it.id, text: it.text, progress: p.progress }).from(l)
    .innerJoin(it, and(eq(it.lessonId, l.id), eq(it.kind, "topic")))
    .innerJoin(p, and(eq(p.lessonId, l.id), eq(p.studentId, userId)))
    .where(and(isStudy(userId), inArray(l.chapterRef, refs))) : [];
  const watched = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.progress.watched?.[r.itemId]) continue;
    const key = chapterKey(r);
    watched.set(key, (watched.get(key) ?? new Set()).add(r.text));
  }
  return (chapter: StudyChapter) => {
    const seen = watched.get(chapterKey(chapter.lesson));
    const saw = (u: Unit) => ({ watched: Boolean(seen?.has(u.text)) });
    return { done: seen ? chapter.topics.filter((t) => topicDone({ unit: t.unit && saw(t.unit), subs: t.subs.map(saw) })).length : 0, total: chapter.topics.length };
  };
}

/** Lessons from the student's teachers, by the syllabus chapter they cover. */
export async function teacherLessons(studentId: string, refs: string[]) {
  const s = schema.studentLessons;
  const rows = refs.length ? await db().select({ id: l.id, title: l.title, teacher: schema.users.name, chapterRef: l.chapterRef }).from(s)
    .innerJoin(l, eq(l.id, s.lessonId)).innerJoin(schema.users, eq(schema.users.id, l.userId))
    .where(and(eq(s.studentId, studentId), inArray(l.chapterRef, refs))).orderBy(desc(s.assignedAt)) : [];
  return rows;
}

export async function chapterView(user: User, trackId: string, subjectId: string, chapterId: string) {
  const found = findStudyChapter(user, trackId, subjectId, chapterId);
  if (!found) return null;
  const { track, subject, chapter } = found;
  const lesson = await studyLesson(user.id, chapter);
  const [rows, progress, settings, fromTeacher] = await Promise.all([
    lesson ? lessonItemRows(lesson.id) : [], lesson ? getStudentProgress(lesson.id, user.id) : {} as StudentProgress,
    settingsFor(user.id, lesson), teacherLessons(user.id, [chapter.lesson.chapterRef]),
  ]);
  const saved = topicRows(rows);
  const states = new Map(await Promise.all([...saved.values()].filter((r) => r.videoId).map(async (r) => [r.id, (await stateOf(user.id, r)).status] as const)));
  const statusOf = (u: Unit) => states.get(saved.get(u.text)?.id ?? "") ?? "idle";
  const ready = await readyMade(user.id, chapter, settings, unitsOf(chapter).filter((u) => statusOf(u) === "idle"));
  const unitView = (u: Unit): UnitView => {
    const row = saved.get(u.text);
    const status: StudyStatus = statusOf(u);
    return {
      key: u.key, name: u.name, status: status === "idle" && ready.has(u.text) ? "cached" : status,
      watched: Boolean(row && progress.watched?.[row.id]), percent: playedPercent((row && progress.played?.[row.id]) || 0), practice: practiceScore(rows, row, progress),
    };
  };
  const topics: TopicView[] = chapter.topics.map((t) => {
    const unit = t.unit && unitView(t.unit), subs = t.subs.map(unitView);
    return { key: t.key, name: t.name, unit, subs, done: topicDone({ unit, subs }) };
  });
  return {
    track: { id: track.id, label: track.label, exam: track.exam }, subject: { id: subject.id, label: subject.label },
    chapter: { id: chapter.id, name: chapter.name, formative: chapter.formative }, topics, fromTeacher, voice: settings.narrator,
    data: { lesson, rows, saved, chapter },
  };
}

/** One topic's page: its video, worked examples and practice set. Answers to unsolved questions never leave the server. */
export async function unitPage(user: User, trackId: string, subjectId: string, chapterId: string, unitKey: string) {
  const view = await chapterView(user, trackId, subjectId, chapterId);
  if (!view) return null;
  const { lesson, rows, saved, chapter } = view.data;
  const units = unitsOf(chapter);
  const index = units.findIndex((u) => u.key === unitKey);
  const unit = units[index];
  if (!unit) return null;
  const topic = view.topics.find((t) => t.unit?.key === unitKey || t.subs.some((s) => s.key === unitKey))!;
  const row = saved.get(unit.text);
  const state = row ? await stateOf(user.id, row) : null;
  const solutionState = async (r: ItemRow) => {
    const s = await stateOf(user.id, r);
    return { status: s.status, error: s.error ?? null, videoId: r.videoUserId === user.id ? r.videoId : null };
  };
  const at = row?.exercisePublishedAt;
  const status = [topic.unit, ...topic.subs].find((u) => u?.key === unitKey)!.status;
  return {
    track: view.track, subject: view.subject, chapter: view.chapter, voice: view.voice,
    unit: { key: unit.key, name: unit.name, within: topic.unit && topic.key !== unitKey ? topic.name : null },
    subs: topic.key === unitKey ? topic.subs : [],
    next: units[index + 1] ? { key: units[index + 1].key, name: units[index + 1].name } : null,
    token: lesson && row ? accountLessonToken(lesson.id) : null, itemId: row?.id ?? null,
    video: { status, stage: state?.stage ?? null, sub: state?.subStatus ?? null, error: state?.error ?? null, id: row?.videoUserId === user.id ? row.videoId : null },
    examples: row ? await Promise.all(rows.filter((r) => r.exampleFor === row.id).map(async (r) => ({ id: r.id, text: r.text, answer: r.answer, solution: r.solution, video: await solutionState(r) }))) : [],
    questions: row && at ? await Promise.all(rows.filter((r) => r.exerciseFor === row.id).sort((a, b) => a.pos - b.pos).map(async (r) => {
      const video = await solutionState(r);
      return { id: r.id, ready: video.status === "done", figure: r.exerciseFigure, video, ...describeStudentQuestion(r, at) };
    })) : [],
  };
}
export type UnitPage = NonNullable<Awaited<ReturnType<typeof unitPage>>>;

/** The chapter studied last, for "Continue studying" on the home page. */
export async function lastStudied(user: User) {
  const recent = await db().select({ chapterRef: l.chapterRef, chapterId: l.chapterId, board: l.board }).from(l).where(isStudy(user.id)).orderBy(desc(l.updatedAt)).limit(5);
  for (const row of recent) {
    const track = trackById(user, trackOf(row.board, row.chapterRef));
    for (const subject of track?.subjects ?? []) {
      const chapter = chaptersOf(subject).find((c) => chapterKey(c.lesson) === chapterKey(row));
      if (!track || !chapter) continue;
      const progress = (await trackProgress(user.id, track))(chapter);
      return { href: studyPath(track.id, subject.id, chapter.id), name: chapter.name, where: `${track.label} · ${subject.label}`, ...progress };
    }
  }
  return null;
}

/* ---------------- doing ---------------- */

/** The chapter's lesson row and this topic's item, created on first use. Safe when two requests arrive together. */
async function ensureUnit(userId: string, chapter: StudyChapter, unit: Unit | null) {
  const settings = await settingsFor(userId, await studyLesson(userId, chapter));
  return db().transaction(async (tx) => {
    const { board, grade, subject, chapterId, chapterRef } = chapter.lesson;
    await tx.insert(l).values({ userId, kind: "study", title: chapter.name.slice(0, 120), board, grade, subject, chapterId, chapterRef, settings }).onConflictDoNothing();
    const [lesson] = await tx.select().from(l).where(and(isStudy(userId), eq(l.chapterRef, chapterRef), eq(l.chapterId, chapterId))).limit(1).for("update");
    if (!unit) return { lesson, item: null };
    await tx.update(l).set({ updatedAt: new Date() }).where(eq(l.id, lesson.id));
    const [found] = await tx.select().from(it).where(and(eq(it.lessonId, lesson.id), eq(it.kind, "topic"), eq(it.text, unit.text))).limit(1);
    if (found) return { lesson, item: found };
    const row = { kind: "topic", text: unit.text };
    const [item] = await tx.insert(it).values({
      lessonId: lesson.id, userId, pos: unitsOf(chapter).findIndex((u) => u.key === unit.key), ...row,
      cacheKey: cacheKey(userId, lesson, lesson.settings as LessonSettings, row),
    }).returning();
    return { lesson, item };
  });
}

/** One paid request per item at a time, so a double tap can't make (and charge for) two videos or practice sets. */
async function once<T>(key: string, seconds: number, fn: () => Promise<T>): Promise<T> {
  const lock = `study:${key}`;
  if (!(await redis().set(lock, "1", "EX", seconds, "NX"))) throw new LessonError("This is already being made. Give it a moment.", 409);
  try { return await fn(); } finally { await redis().del(lock).catch(() => {}); }
}

async function makeVideo(userId: string, lesson: LessonRow, item: ItemRow) {
  return once(`video:${item.id}`, 60, async () => {
    const [hit] = await db().select({ id: schema.videoCache.videoId }).from(schema.videoCache)
      .innerJoin(schema.renderJobs, and(eq(schema.renderJobs.userId, schema.videoCache.userId), eq(schema.renderJobs.videoId, schema.videoCache.videoId), isNotNull(schema.renderJobs.finalKey)))
      .where(eq(schema.videoCache.cacheKey, cacheKey(userId, lesson, lesson.settings as LessonSettings, item))).limit(1);
    // A finished video only needs linking. Anything else needs a renderer.
    if (!hit) {
      if (!hasKey() || !(await workerStatus()).online) throw new LessonError("New videos can’t be made right now. Try again in a little while.", 503);
      if (!(await rateLimit(userId, "study-videos", 20, 3600))) throw new LessonError("You’ve started a lot of videos this hour. Try again a little later.", 429);
    }
    return generateBatch(userId, lesson.id, [item.id]);
  });
}

/** Written practice doesn't use the monthly videos, so it has its own daily limit. */
const DAILY_PRACTICE = 30;
async function checkPracticeLimit(userId: string) {
  if (!(await rateLimit(userId, "study-practice", DAILY_PRACTICE, 86_400))) throw new LessonError("That’s a lot of practice for one day. You can make more tomorrow.", 429);
}

type Body = { track?: unknown; subject?: unknown; chapter?: unknown; unit?: unknown; action?: unknown; voice?: unknown; difficulty?: unknown; count?: unknown; itemId?: unknown };

export async function studyAction(user: User, b: Body) {
  const found = findStudyChapter(user, String(b.track ?? ""), String(b.subject ?? ""), String(b.chapter ?? ""));
  if (!found) throw new LessonError("This chapter isn’t in your syllabus any more. Go back to Study and pick it again.", 404);
  const { chapter, track } = found;

  if (b.action === "voice") {
    if (!isStudyVoice(b.voice) || !PRESETS.some((p) => p.id === b.voice)) throw new LessonError("Choose one of the voices.");
    const { lesson } = await ensureUnit(user.id, chapter, null);
    await updateLesson(user.id, lesson.id, { settings: { narrator: b.voice } });
    return { ok: true };
  }
  if (b.action === "solution") {
    const row = await studyLesson(user.id, chapter);
    if (!row) throw new LessonError("Question not found.", 404);
    const item = (await lessonItemRows(row.id)).find((r) => r.id === b.itemId && (r.exampleFor || r.exerciseFor));
    if (!item) throw new LessonError("This question was replaced. Refresh the page.", 404);
    return makeVideo(user.id, row, item);
  }

  const unit = unitsOf(chapter).find((u) => u.key === b.unit);
  if (!unit) throw new LessonError("This topic isn’t in the chapter any more. Go back and pick it again.", 404);
  if (b.action === "video") {
    const { lesson, item } = await ensureUnit(user.id, chapter, unit);
    return makeVideo(user.id, lesson, item!);
  }
  if (b.action !== "example" && b.action !== "practice") throw new LessonError("Choose what to do with this topic.");

  const difficulty = DIFFICULTIES.find((d) => d === b.difficulty) as Difficulty | undefined;
  if (!difficulty) throw new LessonError("Choose a difficulty.");
  const size = PRACTICE_SIZES.find((n) => n === b.count);
  if (b.action === "practice" && !size) throw new LessonError("Choose how many questions.");
  const { lesson, item } = await ensureUnit(user.id, chapter, unit);
  const guidance = practiceGuidance(track.exam, difficulty);
  return once(`practice:${item!.id}`, 130, async () => {
    await checkPracticeLimit(user.id);
    if (b.action === "practice") return generateExercise(user.id, lesson.id, item!.id, practiceCounts(track.exam, size!), { guidance, replace: true, publish: true });
    // "One more": ask for the worked problems already there plus one.
    const have = (await lessonItemRows(lesson.id)).filter((r) => r.exampleFor === item!.id && r.exampleType === "apply").length;
    const wanted = { conceptCheck: 0, apply: have + 1, explain: 0, transfer: 0 };
    return suggestWorkedExamples(user.id, lesson.id, item!.id, wanted, guidance);
  });
}
