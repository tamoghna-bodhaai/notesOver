import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { StudentProgress } from "../studentPractice";
import { db, schema } from "./db";

const question = schema.lessonItems;
const topic = alias(question, "published_topic");
const topicJoin = and(eq(topic.id, question.exerciseFor), eq(topic.lessonId, question.lessonId));

export async function getPublishedStudentQuestion(lessonId: string, itemId: string) {
  const [row] = await db().select({
    id: question.id, text: question.text, answer: question.answer,
    solution: question.solution, exerciseType: question.exerciseType, publishedAt: topic.exercisePublishedAt,
  }).from(question).innerJoin(topic, topicJoin)
    .where(and(eq(question.lessonId, lessonId), eq(question.id, itemId), isNotNull(topic.exercisePublishedAt))).limit(1);
  return row;
}

const table = schema.studentLessonProgress;

export async function getStudentProgress(lessonId: string, studentId: string) {
  const [row] = await db().select({ progress: table.progress }).from(table)
    .where(and(eq(table.lessonId, lessonId), eq(table.studentId, studentId))).limit(1);
  return row?.progress ?? {};
}

export async function saveStudentProgress(lessonId: string, studentId: string, patch: StudentProgress) {
  if (patch.responses) {
    const ids = Object.keys(patch.responses);
    const published = ids.length ? await db().select({ id: question.id, publishedAt: topic.exercisePublishedAt })
      .from(question).innerJoin(topic, topicJoin)
      .where(and(eq(question.lessonId, lessonId), isNotNull(topic.exercisePublishedAt), inArray(question.id, ids))) : [];
    const revisions = new Map(published.map((row) => [row.id, row.publishedAt?.toISOString()]));
    patch = { ...patch, responses: Object.fromEntries(
      Object.entries(patch.responses).filter(([id, response]) => revisions.get(id) === response.revision),
    ) };
  }

  // Merge only changed fields. Saves in different devices must not erase each other's answers.
  await db().insert(table).values({ lessonId, studentId, progress: patch }).onConflictDoUpdate({
    target: [table.lessonId, table.studentId],
    set: { progress: sql`${table.progress} || excluded.progress || jsonb_build_object(
      'responses', coalesce(${table.progress}->'responses', '{}') || coalesce(excluded.progress->'responses', '{}'),
      'watched', coalesce(${table.progress}->'watched', '{}') || coalesce(excluded.progress->'watched', '{}'),
      'played', coalesce(${table.progress}->'played', '{}') || coalesce(excluded.progress->'played', '{}')
    )` },
  });
}

export function studentJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
