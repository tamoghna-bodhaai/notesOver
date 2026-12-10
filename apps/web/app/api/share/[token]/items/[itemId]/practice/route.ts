import { z } from "zod";
import { MAX_STUDENT_ANSWER } from "@/lib/studentPractice";
import { sharedLessonAccess } from "@/lib/server/lessons";
import { checkStudentAnswer } from "@/lib/server/studentAnswers";
import { getPublishedStudentQuestion, studentJson } from "@/lib/server/studentProgress";

export const runtime = "nodejs";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check"), revision: z.string().max(40), answer: z.string().trim().min(1).max(MAX_STUDENT_ANSWER) }),
  z.object({ action: z.literal("solution"), revision: z.string().max(40) }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ token: string; itemId: string }> }) {
  const { token, itemId } = await params;
  if (!z.uuid().safeParse(itemId).success) return studentJson({ error: "Question unavailable." }, 404);
  const access = await sharedLessonAccess(token);
  if (!access) return studentJson({ error: "This lesson link is unavailable." }, 404);

  const input = requestSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) return studentJson({ error: "Enter an answer to try again." }, 400);
  const question = await getPublishedStudentQuestion(access.lesson.id, itemId);
  if (!question) return studentJson({ error: "This question is no longer available." }, 404);
  if (question.publishedAt?.toISOString() !== input.data.revision) {
    return studentJson({ error: "This question has changed. Try the updated question." }, 409);
  }

  if (input.data.action === "solution") {
    return studentJson({ solution: question.solution?.trim() || question.answer?.trim() || null });
  }
  const feedback = checkStudentAnswer(question, input.data.answer);
  return studentJson({ feedback: feedback ?? "unrecognized" });
}
