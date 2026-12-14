import { eq } from "drizzle-orm";
import { cleanExams, MAX_STUDENT_EXAMS } from "@/lib/study";
import { withUser } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";

export const runtime = "nodejs";

/** PUT /api/student/exams: {exams: string[]}, the exams this student studies for. An empty list means none. */
export const PUT = withUser(async (req, user) => {
  if (user.role !== "student") return Response.json({ error: "Study is for student accounts." }, { status: 403 });
  const exams = cleanExams((await req.json().catch(() => null))?.exams);
  if (!exams) return Response.json({ error: `Choose up to ${MAX_STUDENT_EXAMS} exams from the list.` }, { status: 400 });
  await db().update(schema.users).set({ exams, updatedAt: new Date() }).where(eq(schema.users.id, user.id));
  return Response.json({ exams });
});
