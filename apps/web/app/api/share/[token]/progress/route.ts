import { LESSON_ITEM_LIMIT } from "@/lib/lessonOrder";
import { progressSchema } from "@/lib/studentPractice";
import { sharedLessonAccess } from "@/lib/server/lessons";
import { getStudentProgress, saveStudentProgress, studentJson } from "@/lib/server/studentProgress";

export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

export async function GET(_req: Request, { params }: Context) {
  const access = await sharedLessonAccess((await params).token);
  if (!access?.studentId) return studentJson({ error: "This student invite is unavailable." }, 404);
  return studentJson(await getStudentProgress(access.lesson.id, access.studentId));
}

export async function PATCH(req: Request, { params }: Context) {
  const access = await sharedLessonAccess((await params).token);
  if (!access?.studentId) return studentJson({ error: "This student invite is unavailable." }, 404);
  const input = progressSchema.safeParse(await req.json().catch(() => null));
  if (!input.success || Object.keys(input.data.responses ?? {}).length > LESSON_ITEM_LIMIT) {
    return studentJson({ error: "Progress could not be saved." }, 400);
  }
  await saveStudentProgress(access.lesson.id, access.studentId, input.data);
  return studentJson({ saved: true });
}
