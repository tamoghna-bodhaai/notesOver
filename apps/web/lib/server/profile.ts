/** Sign-up profile: teacher or student, board and classes, plus the student ID teachers enrol by. */
import { randomInt } from "node:crypto";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { CODE_ALPHABET, CODE_LENGTH, type ProfileInput, type ProfileRole } from "../profile";
import { db, schema, type Tx } from "./db";

type Q = Tx | ReturnType<typeof db>;

export class ProfileError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

/** The account's student ID, created the first time it's needed. */
export async function ensureStudentCode(q: Q, userId: string): Promise<string> {
  const u = schema.users;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    // Skip a taken code instead of raising, which would abort the caller's transaction.
    await q.update(u).set({ studentCode: code })
      .where(and(eq(u.id, userId), isNull(u.studentCode), sql`not exists (select 1 from users x where x.student_code = ${code})`));
    const [row] = await q.select({ code: u.studentCode }).from(u).where(eq(u.id, userId)).limit(1);
    if (!row) throw new ProfileError("Account not found.", 404);
    if (row.code) return row.code;
  }
  throw new Error("Could not create a student ID.");
}

/**
 * The role this account is tied to, or null when the person can still choose. Invites, lessons and
 * enrolments settle it: changing role after that would strand them.
 */
export async function lockedRole(q: Q, userId: string): Promise<ProfileRole | null> {
  const { rows } = await q.execute(sql`select
    (exists(select 1 from student_lessons where student_id = ${userId})
      or exists(select 1 from enrollments where student_id = ${userId} and status <> 'declined')
      or exists(select 1 from lessons where user_id = ${userId} and kind = 'study')
      or exists(select 1 from org_members where user_id = ${userId} and role = 'student')) as student,
    (exists(select 1 from users where id = ${userId} and platform_role = 'admin')
      or exists(select 1 from lessons where user_id = ${userId} and kind <> 'study')
      or exists(select 1 from enrollments where teacher_id = ${userId})
      or exists(select 1 from org_members m join organizations o on o.id = m.org_id where m.user_id = ${userId} and m.role <> 'student' and o.kind <> 'personal')) as teacher`);
  const r = rows[0] as { student: boolean; teacher: boolean };
  if (r.teacher) return "teacher";
  return r.student ? "student" : null;
}

export async function saveProfile(userId: string, p: ProfileInput) {
  return db().transaction(async (tx) => {
    const u = schema.users;
    const [row] = await tx.select({ role: u.role, completed: u.profileCompletedAt }).from(u)
      .where(and(eq(u.id, userId), ne(u.authProvider, "lesson-invite"))).limit(1).for("update");
    if (!row) throw new ProfileError("Account not found.", 404);
    const locked = await lockedRole(tx, userId);
    if (locked && p.role !== locked) {
      throw new ProfileError(`This account is set up as a ${locked}. Use a different email or phone for a ${p.role} account.`, 409);
    }
    await tx.update(u).set({
      role: p.role, name: p.name, board: p.board, grades: p.grades, profileCompletedAt: row.completed ?? new Date(), updatedAt: new Date(),
    }).where(eq(u.id, userId));
    const studentCode = p.role === "student" ? await ensureStudentCode(tx, userId) : null;
    return { role: p.role, studentCode };
  });
}

/** What the sign-up dialog starts with: a tied role, and the board and class of a lesson they came in with. */
export async function profileDefaults(userId: string) {
  const [lesson] = await db().select({ board: schema.lessons.board, grade: schema.lessons.grade }).from(schema.studentLessons)
    .innerJoin(schema.lessons, eq(schema.lessons.id, schema.studentLessons.lessonId)).where(eq(schema.studentLessons.studentId, userId)).limit(1);
  return { locked: await lockedRole(db(), userId), board: lesson?.board ?? null, grades: lesson ? [lesson.grade] : [] };
}
