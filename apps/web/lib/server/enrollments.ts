/**
 * A teacher's student list. The teacher asks by student ID; the student accepts or declines. Until they accept,
 * the teacher sees only the ID they typed. Claiming a personal invite link counts as accepting.
 */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { formatStudentCode, parseStudentCode } from "../profile";
import { summarize } from "../studentPractice";
import { db, schema, type Tx } from "./db";
import { LessonError, lessonForStudent, ownLesson } from "./lessons";
import { notifyPeople } from "./notifications";
import type { User } from "./auth";

const e = schema.enrollments;
const u = schema.users;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_CODES = 100;
/** A student who said no isn't asked again by the same teacher for this long. */
const DECLINE_DAYS = 7;

const teacherName = (t: { name: string | null }) => t.name || "Your teacher";

const requestTitle = (t: { name: string | null }) => `${teacherName(t)} wants to add you as a student`;

/** Once a request is answered or withdrawn, its notification has nothing left to open. */
async function clearRequestNotice(tx: Tx, teacherId: string, studentId: string) {
  const [t] = await tx.select({ name: u.name }).from(u).where(eq(u.id, teacherId)).limit(1);
  const n = schema.notifications;
  if (t) await tx.delete(n).where(and(eq(n.userId, studentId), eq(n.kind, "enrollment_request"), eq(n.title, requestTitle(t).slice(0, 120))));
}

/** The organization a teacher's students join, so school admins see them: their first one. */
async function teacherOrg(tx: Tx, teacherId: string) {
  const [org] = await tx.select({ orgId: schema.orgMembers.orgId }).from(schema.orgMembers)
    .where(and(eq(schema.orgMembers.userId, teacherId), sql`${schema.orgMembers.role} <> 'student'`)).orderBy(asc(schema.orgMembers.createdAt)).limit(1);
  return org?.orgId ?? null;
}

export async function activateEnrollment(tx: Tx, teacherId: string, studentId: string) {
  const now = new Date();
  await tx.insert(e).values({ teacherId, studentId, status: "active", requestedAt: now, respondedAt: now })
    .onConflictDoUpdate({ target: [e.teacherId, e.studentId], set: { status: "active", respondedAt: now } });
  const orgId = await teacherOrg(tx, teacherId);
  if (orgId) await tx.insert(schema.orgMembers).values({ orgId, userId: studentId, role: "student" }).onConflictDoNothing();
}

/* ---------------- teacher ---------------- */

export type EnrollResult = { code: string; result: "sent" | "already" | "pending" | "declined" | "unknown" | "invalid" };

/** Ask students to join, by ID. Every ID gets its own outcome, so one typo doesn't stop a whole class. */
export async function requestEnrollments(teacher: User, input: unknown): Promise<EnrollResult[]> {
  const typed = [...new Set((Array.isArray(input) ? input : []).filter((c): c is string => typeof c === "string").map((c) => c.trim().slice(0, 40)).filter(Boolean))];
  if (!typed.length) throw new LessonError("Enter at least one student ID.");
  if (typed.length > MAX_CODES) throw new LessonError(`Add up to ${MAX_CODES} students at a time.`);
  const codes = [...new Set(typed.map(parseStudentCode).filter((c): c is string => !!c))];
  const found = codes.length ? await db().select({ id: u.id, code: u.studentCode }).from(u)
    .where(and(inArray(u.studentCode, codes), eq(u.role, "student"), eq(u.status, "active"))) : [];
  const byCode = new Map(found.map((s) => [s.code, s.id]));
  const out: EnrollResult[] = [];
  const notify: string[] = [];
  const seen = new Set<string>();
  for (const raw of typed) {
    const code = parseStudentCode(raw);
    if (!code) { out.push({ code: raw, result: "invalid" }); continue; }
    if (seen.has(code)) continue;
    seen.add(code);
    const studentId = byCode.get(code);
    const label = formatStudentCode(code);
    if (!studentId) { out.push({ code: label, result: "unknown" }); continue; }
    // New, or declined long enough ago: ask. Anything else is left as it is.
    const [asked] = await db().insert(e).values({ teacherId: teacher.id, studentId })
      .onConflictDoUpdate({
        target: [e.teacherId, e.studentId], set: { status: "pending", requestedAt: new Date(), respondedAt: null },
        setWhere: sql`${e.status} = 'declined' and ${e.respondedAt} < now() - make_interval(days => ${DECLINE_DAYS})`,
      }).returning({ id: e.studentId });
    if (asked) { notify.push(studentId); out.push({ code: label, result: "sent" }); continue; }
    const [row] = await db().select({ status: e.status }).from(e).where(and(eq(e.teacherId, teacher.id), eq(e.studentId, studentId))).limit(1);
    out.push({ code: label, result: row?.status === "active" ? "already" : row?.status === "declined" ? "declined" : "pending" });
  }
  await notifyPeople(notify, { kind: "enrollment_request", title: requestTitle(teacher), body: "Accept or decline the request.", href: "/s" });
  return out;
}

export type RosterRow = { id: string; code: string | null; status: string; name: string | null; board: string | null; grade: number | null; lessons: number; lastSeenAt: string | null; requestedAt: string };

export async function listRoster(teacherId: string): Promise<RosterRow[]> {
  const rows = await db().select({
    id: u.id, code: u.studentCode, status: e.status, name: u.name, board: u.board, grades: u.grades, lastSeenAt: u.lastSeenAt, requestedAt: e.requestedAt,
    lessons: sql<number>`(select count(*)::int from student_lessons s join lessons l on l.id = s.lesson_id where s.student_id = "users"."id" and l.user_id = ${teacherId})`,
  }).from(e).innerJoin(u, eq(u.id, e.studentId)).where(eq(e.teacherId, teacherId)).orderBy(asc(sql`lower(${u.name})`), desc(e.requestedAt));
  return rows.map((r) => {
    const active = r.status === "active"; // before that, only the ID the teacher typed
    return {
      id: r.id, code: r.code ? formatStudentCode(r.code) : null, status: r.status, requestedAt: r.requestedAt.toISOString(), lessons: active ? r.lessons : 0,
      name: active ? r.name : null, board: active ? r.board : null, grade: active ? r.grades?.[0] ?? null : null, lastSeenAt: active ? r.lastSeenAt?.toISOString() ?? null : null,
    };
  });
}

/** End it from either side: the teacher's assigned lessons go, lessons saved from an invite link stay. */
export async function endEnrollment(teacherId: string, studentId: string) {
  if (!UUID.test(teacherId) || !UUID.test(studentId)) throw new LessonError("Not found.", 404);
  await db().transaction(async (tx) => {
    const [row] = await tx.delete(e).where(and(eq(e.teacherId, teacherId), eq(e.studentId, studentId), sql`${e.status} <> 'declined'`)).returning({ status: e.status });
    if (!row) throw new LessonError("Not found.", 404);
    if (row.status !== "active") return clearRequestNotice(tx, teacherId, studentId);
    await tx.execute(sql`delete from student_lessons s using lessons l
      where l.id = s.lesson_id and l.user_id = ${teacherId} and s.student_id = ${studentId} and s.source = 'teacher'`);
    const orgId = await teacherOrg(tx, teacherId);
    // Leave the school too, unless another teacher there, a saved lesson or a school invite keeps them in it.
    if (orgId) {
      await tx.execute(sql`delete from org_members m where m.org_id = ${orgId} and m.user_id = ${studentId} and m.role = 'student'
        and not exists (select 1 from enrollments x join org_members t on t.user_id = x.teacher_id and t.org_id = m.org_id where x.student_id = m.user_id and x.status = 'active')
        and not exists (select 1 from student_lessons s join lessons l on l.id = s.lesson_id join org_members t on t.user_id = l.user_id and t.org_id = m.org_id where s.student_id = m.user_id)
        and not exists (select 1 from invites i where i.org_id = m.org_id and i.accepted_by = m.user_id)`);
    }
  });
}

/* ---------------- student ---------------- */

/** Teachers who asked or who this student is enrolled with. */
export async function listTeachers(studentId: string) {
  return db().select({ id: u.id, name: u.name, status: e.status, requestedAt: e.requestedAt }).from(e).innerJoin(u, eq(u.id, e.teacherId))
    .where(and(eq(e.studentId, studentId), inArray(e.status, ["pending", "active"]))).orderBy(desc(e.requestedAt));
}

export async function respondToEnrollment(student: User, teacherId: string, accept: boolean) {
  if (!UUID.test(teacherId)) throw new LessonError("That request is no longer open.", 404);
  await db().transaction(async (tx) => {
    const [row] = await tx.update(e).set({ status: accept ? "active" : "declined", respondedAt: new Date() })
      .where(and(eq(e.teacherId, teacherId), eq(e.studentId, student.id), eq(e.status, "pending"))).returning({ id: e.teacherId });
    if (!row) throw new LessonError("That request is no longer open.", 404);
    await clearRequestNotice(tx, teacherId, student.id);
    if (accept) await activateEnrollment(tx, teacherId, student.id);
  });
  if (accept) await notifyPeople([teacherId], { kind: "enrollment_accepted", title: `${student.name || "A student"} joined your student list`, body: "You can assign lessons to them now.", href: "/students" });
}

/* ---------------- assigning lessons ---------------- */

/** Everyone on the teacher's list, whether they have this lesson, and how far they are. */
export async function listAssignments(teacherId: string, lessonId: string) {
  const lesson = await ownLesson(teacherId, lessonId);
  const s = schema.studentLessons, p = schema.studentLessonProgress;
  const rows = await db().select({ id: u.id, name: u.name, board: u.board, grades: u.grades, source: s.source, progress: p.progress })
    .from(e).innerJoin(u, eq(u.id, e.studentId))
    .leftJoin(s, and(eq(s.studentId, e.studentId), eq(s.lessonId, lessonId)))
    .leftJoin(p, and(eq(p.studentId, e.studentId), eq(p.lessonId, lessonId)))
    .where(and(eq(e.teacherId, teacherId), eq(e.status, "active"))).orderBy(asc(sql`lower(${u.name})`));
  if (!rows.length) return [];
  const { steps } = await lessonForStudent({ lesson, studentId: null });
  return rows.map((r) => {
    const { percent, answered, questions, watched, videos, finished } = summarize(steps, r.progress ?? {});
    return {
      id: r.id, name: r.name ?? "Student", board: r.board, grade: r.grades?.[0] ?? null, assigned: !!r.source,
      /** Saved from an invite link: the student keeps it, so it can't be unassigned here. */
      byLink: !!r.source && r.source !== "teacher",
      progress: r.source && r.progress ? { percent, answered, questions, watched, videos, finished } : null,
    };
  });
}

/** Set which students on the list have this lesson. Students added get a notification. */
export async function setAssignments(teacher: User, lessonId: string, input: unknown) {
  const lesson = await ownLesson(teacher.id, lessonId);
  if (!Array.isArray(input) || input.length > 2000 || !input.every((x) => typeof x === "string" && UUID.test(x))) throw new LessonError("Choose students from your list.");
  const want = [...new Set(input as string[])];
  const s = schema.studentLessons;
  const added = await db().transaction(async (tx) => {
    const active = new Set((await tx.select({ id: e.studentId }).from(e).where(and(eq(e.teacherId, teacher.id), eq(e.status, "active"))).for("share")).map((r) => r.id));
    if (want.some((id) => !active.has(id))) throw new LessonError("One of those students is no longer on your list. Refresh and try again.", 409);
    await tx.delete(s).where(and(eq(s.lessonId, lessonId), eq(s.source, "teacher"), want.length ? sql`${s.studentId} not in (${sql.join(want.map((id) => sql`${id}::uuid`), sql`, `)})` : undefined));
    if (!want.length) return [];
    return tx.insert(s).values(want.map((studentId) => ({ studentId, lessonId, source: "teacher" }))).onConflictDoNothing().returning({ id: s.studentId });
  });
  await notifyPeople(added.map((r) => r.id), { kind: "lesson_assigned", title: `New lesson: ${lesson.title}`, body: `From ${teacherName(teacher)}`, href: `/s/lessons/${lessonId}` });
  return { added: added.length };
}
