/** Needs a migrated Postgres: DATABASE_URL=… npx tsx --env-file=../../.env --test lib/server/enrollments.test.ts. Skipped without one. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "./db";
import { endEnrollment, listAssignments, listRoster, requestEnrollments, respondToEnrollment, setAssignments } from "./enrollments";
import { lockedRole, saveProfile } from "./profile";
import { releaseVideos, reserveVideos } from "./usage";
import type { User } from "./auth";

const skip = !process.env.DATABASE_URL;
process.env.ENFORCE_LIMITS = "1";
const ids: string[] = [];
const lessonId = randomUUID();
let teacher: User, student: User, code: string;

async function person(name: string, role: "teacher" | "student", grades: number[]) {
  const [row] = await db().insert(schema.users).values({ name, email: `${randomUUID()}@test.local`, authProvider: "dev" }).returning({ id: schema.users.id });
  ids.push(row.id);
  const saved = await saveProfile(row.id, { role, name, board: "cbse", grades });
  const [user] = await db().select().from(schema.users).where(eq(schema.users.id, row.id));
  return { user: user as unknown as User, code: saved.studentCode };
}
const hasLesson = async () => (await db().select().from(schema.studentLessons).where(and(eq(schema.studentLessons.studentId, student.id), eq(schema.studentLessons.lessonId, lessonId)))).length === 1;

before(async () => {
  if (skip) return;
  teacher = (await person("Test Teacher", "teacher", [9, 10])).user;
  const s = await person("Test Student", "student", [10]);
  student = s.user; code = s.code!;
  await db().insert(schema.lessons).values({ id: lessonId, userId: teacher.id, title: "Test lesson", board: "cbse", grade: 10, subject: "science", chapterId: "x", chapterName: "Light", chapterRef: "x", settings: {} } as unknown as typeof schema.lessons.$inferInsert);
});
after(async () => {
  if (skip) return;
  await db().delete(schema.users).where(inArray(schema.users.id, ids));
  process.exit(process.exitCode ?? 0); // the pool keeps the process open
});

test("a student gets 20 videos, even when asked for in parallel, and deleting jobs gives none back", { skip }, async () => {
  const tries = await Promise.all(Array.from({ length: 25 }, () => reserveVideos(student.id, [randomUUID()]).then(() => true, () => false)));
  assert.equal(tries.filter(Boolean).length, 20);
  await assert.rejects(reserveVideos(student.id, [randomUUID()]), /20/);
  const [row] = await db().select().from(schema.videoUsage).where(eq(schema.videoUsage.userId, student.id)).limit(1);
  await releaseVideos(student.id, [row.videoId]);
  await reserveVideos(student.id, [randomUUID()]);
  await assert.rejects(reserveVideos(student.id, [randomUUID()]));
});

test("request, accept, assign, leave", { skip }, async () => {
  await assert.rejects(setAssignments(teacher, lessonId, [student.id]), /no longer on your list/);
  assert.deepEqual((await requestEnrollments(teacher, [code, code.toLowerCase(), "nope", "XP-2222-2222"])).map((r) => r.result), ["sent", "invalid", "unknown"]);
  assert.equal((await requestEnrollments(teacher, [code]))[0].result, "pending");
  const [waiting] = await listRoster(teacher.id);
  assert.equal(waiting.name, null, "the name stays hidden until they accept");
  await assert.rejects(setAssignments(teacher, lessonId, [student.id]), /no longer on your list/);
  const notices = () => db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, student.id), eq(schema.notifications.kind, "enrollment_request")));
  assert.equal((await notices()).length, 1);
  await respondToEnrollment(student, teacher.id, true);
  assert.equal((await notices()).length, 0, "an answered request leaves the inbox");
  assert.equal((await listRoster(teacher.id))[0].name, "Test Student");
  assert.equal((await setAssignments(teacher, lessonId, [student.id])).added, 1);
  assert.equal((await listAssignments(teacher.id, lessonId))[0].assigned, true);
  assert.equal(await lockedRole(db(), student.id), "student");
  await endEnrollment(teacher.id, student.id);
  assert.equal(await hasLesson(), false);
});

test("a declined teacher can't ask again straight away", { skip }, async () => {
  await requestEnrollments(teacher, [code]);
  await respondToEnrollment(student, teacher.id, false);
  assert.equal((await requestEnrollments(teacher, [code]))[0].result, "declined");
  await assert.rejects(respondToEnrollment(student, teacher.id, true), /no longer open/);
});

test("a lesson saved from an invite link survives unassigning and leaving", { skip }, async () => {
  await db().delete(schema.enrollments).where(eq(schema.enrollments.studentId, student.id));
  await requestEnrollments(teacher, [code]);
  await respondToEnrollment(student, teacher.id, true);
  await db().insert(schema.studentLessons).values({ studentId: student.id, lessonId, source: "invite" });
  await setAssignments(teacher, lessonId, []);
  assert.equal(await hasLesson(), true);
  await endEnrollment(teacher.id, student.id);
  assert.equal(await hasLesson(), true);
});
