import { withTeacher } from "@/lib/server/auth";
import { addProblems, deleteLesson, lessonState, updateLesson } from "@/lib/server/lessons";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** GET /api/lessons/:id — lesson, items in order, and each item's video state. */
export const GET = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => lessonState(user.id, id));
});

/** PATCH /api/lessons/:id — {title?, settings?, budget?, order?: itemId[], source?: {corpusId, mode} | null}. */
export const PATCH = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  return handle(() => updateLesson(user.id, id, b));
});

/** POST /api/lessons/:id — {problems: [{text, answer?, solution?}]} appends worksheet problems. */
export const POST = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  return handle(() => addProblems(user.id, id, Array.isArray(b.problems) ? b.problems : []));
});

/** DELETE /api/lessons/:id — removes the lesson; its videos stay in the library. */
export const DELETE = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => deleteLesson(user.id, id));
});
