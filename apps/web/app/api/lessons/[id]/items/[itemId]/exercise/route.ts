import { withUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { discardExercise, generateExercise, LessonError, setExercisePublished } from "@/lib/server/lessons";

export const runtime = "nodejs";
export const maxDuration = 120;
type Context = { params: Promise<{ id: string; itemId: string }> };

export const POST = withUser<Context>(async (_req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(() => generateExercise(user.id, id, itemId));
});

export const PATCH = withUser<Context>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => {
    if (typeof body?.published !== "boolean") throw new LessonError("Choose whether to publish the exercise.");
    return setExercisePublished(user.id, id, itemId, body.published);
  });
});

export const DELETE = withUser<Context>(async (_req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(() => discardExercise(user.id, id, itemId));
});
