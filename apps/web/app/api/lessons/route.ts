import { withUser } from "@/lib/server/auth";
import { createLesson, listLessons } from "@/lib/server/lessons";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/lessons — the teacher's lessons, newest first. */
export const GET = withUser(async (_req, user) => handle(async () => ({ lessons: await listLessons(user.id) })));

/** POST /api/lessons — {board, grade, subject, chapterId, title?, settings?, selection?} → {id}. selection: the picked topics/subtopics/concepts (omit for the whole chapter). */
export const POST = withUser(async (req, user) => {
  const b = await req.json().catch(() => ({}));
  return handle(async () => ({ id: await createLesson(user.id, { board: String(b.board ?? ""), grade: Number(b.grade), subject: String(b.subject ?? ""), chapterId: String(b.chapterId ?? ""), title: typeof b.title === "string" ? b.title : undefined, settings: b.settings, selection: Array.isArray(b.selection) ? b.selection : undefined }) }), 201);
});
