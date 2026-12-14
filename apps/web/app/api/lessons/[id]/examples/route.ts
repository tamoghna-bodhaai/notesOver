import { withTeacher } from "@/lib/server/auth";
import { exerciseCountsSchema } from "@/lib/exerciseDraft";
import { DEFAULT_WORKED_EXAMPLE_COUNTS, MAX_EXERCISE_QUESTIONS } from "@/lib/exerciseSettings";
import { handle } from "@/lib/server/lessonRoute";
import { addWorkedExample, LessonError, suggestWorkedExamples } from "@/lib/server/lessons";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const maxDuration = 120;
type Context = { params: Promise<{ id: string }> };

export const POST = withTeacher<Context>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(async () => {
    if (body?.suggest === true) {
      const counts = exerciseCountsSchema.safeParse(body.counts ?? DEFAULT_WORKED_EXAMPLE_COUNTS);
      if (!counts.success) throw new LessonError(`Choose 1–${MAX_EXERCISE_QUESTIONS} worked examples using whole-number counts.`);
      if (!(await rateLimit(user.id, "worked-examples", 30, 3600))) throw new LessonError("Too many example requests. Try again later or add your own example.", 429);
      return suggestWorkedExamples(user.id, id, typeof body.exampleFor === "string" ? body.exampleFor : undefined, counts.data);
    }
    if (typeof body?.exampleFor !== "string") throw new LessonError("Choose the explainer for this worked example.");
    return addWorkedExample(user.id, id, body.exampleFor, body);
  });
});
