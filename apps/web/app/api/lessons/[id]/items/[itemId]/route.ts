import { withTeacher } from "@/lib/server/auth";
import { deleteItem, itemTutorId, itemVideoJob, LessonError, updateItem } from "@/lib/server/lessons";
import { scenesOf } from "@/lib/server/jobs";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; itemId: string }> };

/** Scene timing and tutor history ID for an item's finished playback. */
export const GET = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(async () => {
    const job = await itemVideoJob({ userId: user.id, lessonId: id }, itemId);
    if (!job) throw new LessonError("Video not found", 404);
    return { id: itemTutorId(user.id, itemId, job), scenes: scenesOf(job, true) ?? [] };
  });
});

/** Edit a problem or a draft exercise question, including its optional figure. */
export const PATCH = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  const b = await req.json().catch(() => ({}));
  return handle(() => updateItem(user.id, id, itemId, b));
});

export const DELETE = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(() => deleteItem(user.id, id, itemId));
});
