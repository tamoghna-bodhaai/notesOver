/** Data for the signed-in student's pages under /s. Every function takes the student's own user id. */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { summarize } from "../studentPractice";
import { db, schema } from "./db";
export { summarize };
import { itemTutorId, lessonForStudent, lessonItemVideo } from "./lessons";

export type StudentLessonCard = {
  id: string; title: string; board: string; grade: number; subject: string; chapterName: string;
  videos: number; watched: number; questions: number; answered: number; finished: boolean;
  /** 0–100 over videos opened plus questions answered. */
  percent: number; resumeTitle: string | null; assignedAt: Date; touched: boolean;
};

async function assigned(studentId: string) {
  return db().select({ lesson: schema.lessons, assignedAt: schema.studentLessons.assignedAt })
    .from(schema.studentLessons).innerJoin(schema.lessons, eq(schema.lessons.id, schema.studentLessons.lessonId))
    .where(eq(schema.studentLessons.studentId, studentId)).orderBy(desc(schema.studentLessons.assignedAt));
}

export async function listStudentLessons(studentId: string): Promise<StudentLessonCard[]> {
  const rows = await assigned(studentId);
  if (!rows.length) return [];
  const p = schema.studentLessonProgress;
  const saved = await db().select({ lessonId: p.lessonId, progress: p.progress }).from(p)
    .where(and(eq(p.studentId, studentId), inArray(p.lessonId, rows.map((r) => r.lesson.id))));
  const byLesson = new Map(saved.map((r) => [r.lessonId, r.progress]));
  return Promise.all(rows.map(async ({ lesson, assignedAt }) => {
    const l = await lessonForStudent({ lesson, studentId });
    const progress = byLesson.get(lesson.id) ?? {};
    return {
      id: lesson.id, title: l.title, board: l.board, grade: l.grade, subject: l.subject, chapterName: l.chapterName,
      assignedAt, touched: byLesson.has(lesson.id), ...summarize(l.steps, progress),
    };
  }));
}

export type StudentDoubt = { lessonId: string; lessonTitle: string; itemId: string; videoTitle: string; at: number; t: number; lines: { who: string; text?: string }[] };

/** Saved tutor conversations, newest first, each linked back to the lesson video it was asked on. */
export async function listStudentDoubts(studentId: string, limit = 50): Promise<StudentDoubt[]> {
  const c = schema.tutorChats;
  const chats = await db().select({ videoId: c.videoId, chat: c.chat }).from(c).where(eq(c.userId, studentId)).orderBy(desc(c.at)).limit(limit);
  if (!chats.length) return [];
  const where = new Map<string, { lessonId: string; lessonTitle: string; itemId: string; videoTitle: string }>();
  for (const { lesson } of await assigned(studentId)) {
    const l = await lessonForStudent({ lesson, studentId });
    for (const step of l.steps) {
      const ids = step.kind === "video" ? [{ id: step.id, title: step.item.title || "Lesson video" }]
        : step.questions.map((q, i) => ({ id: q.id, title: `${step.title} · solution ${i + 1}` }));
      for (const { id, title } of ids) {
        const job = await lessonItemVideo(lesson.id, id, true);
        if (job) where.set(itemTutorId(studentId, id, job), { lessonId: lesson.id, lessonTitle: l.title, itemId: id, videoTitle: title });
      }
    }
  }
  return chats.flatMap(({ videoId, chat }) => {
    const place = where.get(videoId);
    const x = chat as { at: number; t: number; lines: { who: string; text?: string }[] };
    return place ? [{ ...place, at: x.at, t: x.t, lines: x.lines ?? [] }] : [];
  });
}

/** Schools/teachers the student is attached to, for the account page. */
export async function studentContext(studentId: string) {
  const orgs = await db().select({ name: schema.organizations.name, kind: schema.organizations.kind })
    .from(schema.orgMembers).innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgMembers.orgId))
    .where(and(eq(schema.orgMembers.userId, studentId), eq(schema.orgMembers.role, "student"))).orderBy(asc(schema.orgMembers.createdAt));
  const rows = await assigned(studentId);
  const classes = [...new Set(rows.map(({ lesson }) => `${lesson.board}|${lesson.grade}`))];
  return { schools: orgs.map((o) => o.name), classes, lessons: rows.length };
}

/** Remove the student's learning data (progress, saved doubts, lesson list). The account itself stays. */
export async function clearStudentData(studentId: string) {
  await db().transaction(async (tx) => {
    await tx.delete(schema.studentLessonProgress).where(eq(schema.studentLessonProgress.studentId, studentId));
    await tx.delete(schema.tutorChats).where(eq(schema.tutorChats.userId, studentId));
    await tx.delete(schema.studentLessons).where(eq(schema.studentLessons.studentId, studentId));
    // Old invite links stop opening this account's data.
    await tx.update(schema.users).set({ inviteTokenHash: null, updatedAt: new Date() }).where(eq(schema.users.claimedBy, studentId));
  });
}
