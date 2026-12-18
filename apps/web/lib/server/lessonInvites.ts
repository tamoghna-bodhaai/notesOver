import { audioKey } from "./tutorAudio";
import { copy } from "./storage";
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { hashToken } from "./auth";
import { db, schema, type Tx } from "./db";
import { LessonError, lessonForStudent, ownLesson } from "./lessons";
import { summarize } from "./studentHome";
import { activateEnrollment } from "./enrollments";
import { ensureStudentCode, lockedRole } from "./profile";

const students = schema.users;
const lessonStudents = (lessonId: string) =>
  and(eq(students.inviteLessonId, lessonId), eq(students.authProvider, "lesson-invite"));

export async function listStudentInvites(userId: string, lessonId: string) {
  const lesson = await ownLesson(userId, lessonId);
  const rows = await db().select({ id: students.id, name: students.name, tokenHash: students.inviteTokenHash, claimedBy: students.claimedBy })
    .from(students).where(lessonStudents(lessonId)).orderBy(asc(students.createdAt));
  if (!rows.length) return [];
  // What each student has done, measured against what they can currently see.
  const { steps } = await lessonForStudent({ lesson, studentId: null });
  const p = schema.studentLessonProgress;
  const saved = await db().select({ studentId: p.studentId, progress: p.progress }).from(p)
    .where(and(eq(p.lessonId, lessonId), inArray(p.studentId, rows.map((r) => r.claimedBy ?? r.id))));
  const byStudent = new Map(saved.map((r) => [r.studentId, r.progress]));
  return rows.map(({ id, name, tokenHash, claimedBy }) => {
    const progress = byStudent.get(claimedBy ?? id);
    const { percent, answered, questions, watched, videos, finished } = summarize(steps, progress ?? {});
    return { id, name, active: Boolean(tokenHash), claimed: Boolean(claimedBy), progress: progress ? { percent, answered, questions, watched, videos, finished } : null };
  });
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

export class ClaimError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

/** The invite row behind a raw 43-character invite token, if it can still be claimed by `accountId`. */
async function claimableInvite(tx: Tx, token: string, accountId?: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await tx.select({ id: students.id, lessonId: students.inviteLessonId, claimedBy: students.claimedBy, ownerId: schema.lessons.userId })
    .from(students).innerJoin(schema.lessons, eq(schema.lessons.id, students.inviteLessonId))
    .where(and(eq(students.inviteTokenHash, hashToken(token)), eq(students.authProvider, "lesson-invite"))).limit(1).for("update");
  if (!row?.lessonId || (row.claimedBy && row.claimedBy !== accountId)) return null;
  return { ...row, lessonId: row.lessonId };
}

/** A valid unclaimed invite lets a brand-new student sign up even when sign-up is invite-only. */
export async function inviteAllowsSignup(tx: Tx, token: string | null) {
  return token ? Boolean(await claimableInvite(tx, token)) : false;
}

/**
 * Attach an invite link to a signed-in student account: the lesson joins the account's /s dashboard,
 * progress and tutor chats move over, and the teacher's org gains the student. Accounts tied to teaching
 * (lessons, a school, a student list) can't claim (they'd lose their workspace to the student UI).
 */
export async function claimInvite(tx: Tx, accountId: string, token: string) {
  const invite = await claimableInvite(tx, token, accountId);
  if (!invite) throw new ClaimError("This invite link has already been used or was replaced by your teacher.", 404);
  const [account] = await tx.select({ role: students.role }).from(students).where(eq(students.id, accountId)).limit(1);
  if (!account || (account.role !== "student" && (await lockedRole(tx, accountId)) === "teacher")) {
    throw new ClaimError("You're signed in with a teacher account. Sign out and sign in with the student's own email or phone.", 403);
  }
  if (account.role !== "student") await tx.update(students).set({ role: "student", updatedAt: new Date() }).where(eq(students.id, accountId));
  await ensureStudentCode(tx, accountId);
  await tx.insert(schema.studentLessons).values({ studentId: accountId, lessonId: invite.lessonId, source: "invite" }).onConflictDoNothing();
  await tx.update(students).set({ claimedBy: accountId, updatedAt: new Date() }).where(eq(students.id, invite.id));
  // Progress: keep whichever answers exist on both sides (the account's win on conflict).
  const p = schema.studentLessonProgress;
  await tx.execute(sql`insert into ${p} (lesson_id, student_id, progress)
    select lesson_id, ${accountId}, progress from ${p} where lesson_id = ${invite.lessonId} and student_id = ${invite.id}
    on conflict (lesson_id, student_id) do update set progress = excluded.progress || ${p}.progress
      || jsonb_build_object('responses', coalesce(excluded.progress->'responses', '{}') || coalesce(${p}.progress->'responses', '{}'),
        'watched', coalesce(excluded.progress->'watched', '{}') || coalesce(${p}.progress->'watched', '{}'))`);
  const c = schema.tutorChats;
  const transferred = await tx.execute<{video_id:string;chat:unknown}>(sql`insert into ${c} (user_id, video_id, at, chat, created_at)
    select ${accountId}, video_id, at, chat, created_at from ${c} where user_id = ${invite.id} on conflict do nothing
    returning video_id, chat`);
  for (const row of transferred.rows) {
    const from = audioKey(invite.id,row.video_id,row.chat);
    const to = audioKey(accountId,row.video_id,row.chat);
    if (from && to) await copy(from,to,"audio/ogg");
  }
  // Using the teacher's link is the student's yes to being on their list.
  await activateEnrollment(tx, invite.ownerId, accountId);
  return { lessonId: invite.lessonId };
}

/** For the /l/<token> page: whether this personal invite can still be saved to an account, or who has it. */
export async function inviteClaimState(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await db().select({ claimedBy: students.claimedBy, lessonId: students.inviteLessonId })
    .from(students).where(and(eq(students.inviteTokenHash, hashToken(token)), eq(students.authProvider, "lesson-invite"))).limit(1);
  return row ? { claimedBy: row.claimedBy, lessonId: row.lessonId } : null;
}
