import { withTeacher } from "@/lib/server/auth";
import { itemTutorId, itemVideoJob, LessonError } from "@/lib/server/lessons";
import { startTutorSession } from "@/lib/server/tutor";

export const runtime = "nodejs";

export const POST = withTeacher<{ params: Promise<{ id: string; itemId: string }> }>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  const job = await itemVideoJob({ userId: user.id, lessonId: id }, itemId).catch((error: unknown) => {
    if (error instanceof LessonError && error.status === 404) return null;
    throw error;
  });
  if (!job) return Response.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) ?? {};
  const videoId = itemTutorId(user.id, itemId, job);
  if (body.videoId !== videoId) return Response.json({ error: "This lesson video has changed. Reopen it to ask the tutor." }, { status: 409 });
  return startTutorSession(user.id, videoId, job, body);
});
