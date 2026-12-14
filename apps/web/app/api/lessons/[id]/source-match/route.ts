import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { matchLesson } from "@/lib/server/lessons";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/lessons/:id/source-match: find where the lesson's material teaches each topic, before any video is made. */
export const POST = withTeacher<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  if (!(await rateLimit(user.id, "source-match", 60, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  return handle(() => matchLesson(user.id, id));
});
