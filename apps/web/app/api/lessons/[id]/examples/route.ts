import { withUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { addWorkedExample, LessonError, suggestWorkedExamples } from "@/lib/server/lessons";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };

export const POST = withUser<Context>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(async () => {
    if (body?.suggest === true) {
      if (!(await rateLimit(user.id, "worked-examples", 30, 3600))) throw new LessonError("Too many example requests. Try again later or add your own example.", 429);
      return suggestWorkedExamples(user.id, id, typeof body.exampleFor === "string" ? body.exampleFor : undefined);
    }
    if (typeof body?.exampleFor !== "string") throw new LessonError("Choose the explainer for this worked example.");
    return addWorkedExample(user.id, id, body.exampleFor, body);
  });
});
