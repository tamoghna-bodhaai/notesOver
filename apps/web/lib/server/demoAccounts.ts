import { eq, inArray, sql } from "drizzle-orm";
import { DEMO_ACCOUNTS } from "../demoAccounts";
import { SignInError } from "./accounts";
import { db, schema, type Tx } from "./db";
import { cacheKey, cleanSettings, createLesson } from "./lessons";

const SCHOOL_ID = "031c89c5-89cb-4ac8-a21e-5b9272daf4ee";
const accounts = Object.values(DEMO_ACCOUNTS);

async function createDemoLesson(tx: Tx, teacherId: string) {
  const settings = cleanSettings(undefined);
  const lessonId = await createLesson(teacherId, {
    board: "cbse", grade: 9, subject: "science", chapterId: "motion", title: "Demo lesson · Motion", settings,
    selection: [{ kind: "topic", name: "Displacement, velocity and acceleration" }],
  }, tx);
  const [lesson] = await tx.select().from(schema.lessons).where(eq(schema.lessons.id, lessonId));
  const [topic] = await tx.update(schema.lessonItems).set({ exercisePublishedAt: new Date() })
    .where(eq(schema.lessonItems.lessonId, lessonId)).returning({ id: schema.lessonItems.id });
  const question = {
    kind: "problem", exerciseFor: topic.id, pos: 1, exerciseType: "apply" as const,
    text: "A cyclist travels 120 metres in 15 seconds. What is the cyclist’s average speed?",
    answer: "8 m/s",
    solution: "Divide the total distance by the elapsed time: 120 m ÷ 15 s = 8 m/s.",
  };
  await tx.insert(schema.lessonItems).values({
    userId: teacherId, lessonId, ...question, cacheKey: cacheKey(teacherId, lesson, settings, question),
  });
  return lessonId;
}

/** Provision the school before routing any of its demo accounts into the ordinary dev sign-in. */
export async function prepareDemoAccount(email: string) {
  if (!accounts.some((account) => account.email === email)) return undefined;
  return db().transaction(async (tx) => {
    // First sign-ins for different actors can arrive together.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${SCHOOL_ID}, 0))`);
    const { users, organizations, orgMembers, invites } = schema;
    await tx.insert(users).values(accounts.map((account) => ({
      email: account.email, name: account.label, authProvider: "dev", authSubject: account.email, board: "cbse", grades: [9], profileCompletedAt: new Date(),
    }))).onConflictDoUpdate({
      target: users.email,
      set: { name: sql`excluded.name` },
      setWhere: sql`${users.authProvider} = 'dev' and ${users.name} is null`,
    });
    const rows = await tx.select().from(users).where(inArray(users.email, accounts.map((account) => account.email))).for("update");
    const admin = rows.find((row) => row.email === DEMO_ACCOUNTS.admin.email);
    const teacher = rows.find((row) => row.email === DEMO_ACCOUNTS.teacher.email);
    const student = rows.find((row) => row.email === DEMO_ACCOUNTS.student.email);
    if (!admin || !teacher || !student || rows.some((row) => row.authProvider !== "dev")) {
      throw new SignInError("A demo email is already linked to another account in this database.");
    }

    const [school] = await tx.insert(organizations).values({
      id: SCHOOL_ID, kind: "school", name: "Demo school", createdBy: admin.id,
    }).onConflictDoNothing().returning({ id: organizations.id });
    if (school) {
      await tx.update(users).set({ role: "student", platformRole: null }).where(eq(users.id, student.id));
      await tx.update(users).set({ role: "teacher", platformRole: null }).where(eq(users.id, teacher.id));
      await tx.update(users).set({ platformRole: "admin" }).where(eq(users.id, admin.id));
      await tx.insert(orgMembers).values([
        { orgId: SCHOOL_ID, userId: admin.id, role: "admin" },
        { orgId: SCHOOL_ID, userId: teacher.id, role: "teacher" },
        { orgId: SCHOOL_ID, userId: student.id, role: "student" },
      ]);
      const acceptedAt = new Date();
      const expiresAt = new Date(acceptedAt.getTime() + 14 * 86_400_000);
      await tx.insert(invites).values([
        { orgId: SCHOOL_ID, email: teacher.email, role: "teacher", invitedBy: admin.id, acceptedBy: teacher.id, acceptedAt, expiresAt },
        { orgId: SCHOOL_ID, email: student.email, role: "student", invitedBy: teacher.id, acceptedBy: student.id, acceptedAt, expiresAt },
      ]);
    }

    let lessonId = student.inviteLessonId;
    if (!lessonId) {
      lessonId = await createDemoLesson(tx, teacher.id);
      await tx.update(users).set({ inviteLessonId: lessonId }).where(eq(users.id, student.id));
    }
    await tx.insert(schema.studentLessons).values({ studentId: student.id, lessonId, source: "demo" }).onConflictDoNothing();
    await tx.insert(schema.enrollments).values({ teacherId: teacher.id, studentId: student.id, status: "active", respondedAt: new Date() }).onConflictDoNothing();
    if (email === admin.email) return "/admin";
    if (email === teacher.email) return `/lessons/${lessonId}`;
    return "/s";
  });
}
