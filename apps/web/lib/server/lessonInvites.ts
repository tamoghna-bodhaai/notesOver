import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { hashToken } from "./auth";
import { db, schema } from "./db";
import { LessonError, ownLesson } from "./lessons";

const students = schema.users;
const lessonStudents = (lessonId: string) =>
  and(eq(students.inviteLessonId, lessonId), eq(students.authProvider, "lesson-invite"));

export async function listStudentInvites(userId: string, lessonId: string) {
  await ownLesson(userId, lessonId);
  const rows = await db().select({ id: students.id, name: students.name, tokenHash: students.inviteTokenHash })
    .from(students).where(lessonStudents(lessonId)).orderBy(asc(students.createdAt));
  return rows.map(({ id, name, tokenHash }) => ({ id, name, active: Boolean(tokenHash) }));
}

export async function createStudentInvite(userId: string, lessonId: string, name: unknown) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80) throw new LessonError("Enter a student name up to 80 characters.");
  await ownLesson(userId, lessonId);
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  // Invite identities only access their lesson through the dedicated share routes.
  await db().insert(students).values({
    id, name: name.trim(), email: `${id}@student.invalid`, role: "student",
    authProvider: "lesson-invite", inviteLessonId: lessonId, inviteTokenHash: hashToken(token),
  });
  return { id, token };
}

export async function updateStudentInvite(userId: string, lessonId: string, studentId: string, active: boolean) {
  await ownLesson(userId, lessonId);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(studentId)) throw new LessonError("Student invite not found.", 404);
  const token = active ? randomBytes(32).toString("base64url") : null;
  const [row] = await db().update(students).set({ inviteTokenHash: token ? hashToken(token) : null, updatedAt: new Date() })
    .where(and(lessonStudents(lessonId), eq(students.id, studentId))).returning({ id: students.id });
  if (!row) throw new LessonError("Student invite not found.", 404);
  return { id: row.id, token };
}
