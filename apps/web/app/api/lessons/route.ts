import { withTeacher } from "@/lib/server/auth";
import { createLesson, listLessons } from "@/lib/server/lessons";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/lessons — the teacher's lessons, newest first. */
export const GET = withTeacher(async (_req, user) => handle(async () => ({ lessons: await listLessons(user.id) })));

/** POST /api/lessons — {board, grade, subject, chapterId, title?, settings?, selection?, source?} → {id}. source: {corpusId, mode} to write from textbooks & notes; omit for AI generated. selection: the picked topics and subtopics (omit for the whole chapter). */
export const POST = withTeacher(async (req, user) => {
  const b = await req.json().catch(() => ({}));
  return handle(async () => ({ id: await createLesson(user.id, { board: String(b.board ?? ""), grade: Number(b.grade), subject: String(b.subject ?? ""), materialTopics: b.materialTopics, chapterId: String(b.chapterId ?? ""), title: typeof b.title === "string" ? b.title : undefined, settings: b.settings, source: b.source, selection: Array.isArray(b.selection) ? b.selection : undefined }) }), 201);
});
