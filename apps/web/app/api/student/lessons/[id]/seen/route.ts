import { and, eq, isNull } from "drizzle-orm";
import { withUser } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";

export const runtime = "nodejs";

/** POST — the student opened this lesson: stop highlighting it as new. */
export const POST = withUser<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error: "Lesson not found." }, { status: 404 });
  const s = schema.studentLessons;
  const rows = await db().update(s).set({ seenAt: new Date() }).where(and(eq(s.studentId, user.id), eq(s.lessonId, id), isNull(s.seenAt))).returning({ id: s.lessonId });
  return Response.json({ changed: rows.length > 0 });
});
