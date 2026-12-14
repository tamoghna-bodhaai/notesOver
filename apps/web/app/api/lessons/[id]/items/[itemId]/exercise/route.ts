import { exerciseCountsSchema } from "@/lib/exerciseDraft";
import { MAX_EXERCISE_QUESTIONS } from "@/lib/exerciseSettings";
import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { discardExercise, generateExercise, LessonError, setExercisePublished } from "@/lib/server/lessons";

export const runtime = "nodejs";
export const maxDuration = 120;
type Context = { params: Promise<{ id: string; itemId: string }> };

export const POST = withTeacher<Context>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(async () => {
    const raw = await req.text();
    if (!raw) return generateExercise(user.id, id, itemId);
    let body: { counts?: unknown } | null;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new LessonError("Exercise settings must be valid JSON.");
    }
    const counts = exerciseCountsSchema.safeParse(body?.counts);
    if (!counts.success) throw new LessonError(`Choose between 1 and ${MAX_EXERCISE_QUESTIONS} questions using whole-number counts for each type.`);
    return generateExercise(user.id, id, itemId, counts.data);
  });
});

export const PATCH = withTeacher<Context>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => {
    if (typeof body?.published !== "boolean") throw new LessonError("Choose whether to publish the exercise.");
    return setExercisePublished(user.id, id, itemId, body.published);
  });
});

export const DELETE = withTeacher<Context>(async (_req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(() => discardExercise(user.id, id, itemId));
});
