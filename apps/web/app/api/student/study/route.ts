import { withUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { studyAction } from "@/lib/server/study";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * POST /api/student/study: {track, subject, chapter, action} plus
 *  - video {unit}: link a ready-made video, or make a new one (uses one of the month's videos)
 *  - example {unit, difficulty} / practice {unit, difficulty, count}: written questions with solutions
 *  - solution {itemId}: a video for one example or practice question
 *  - voice {voice}: the narrator for this chapter's next videos
 */
export const POST = withUser(async (req, user) => {
  if (user.role !== "student") return Response.json({ error: "Study is for student accounts." }, { status: 403 });
  const body = await req.json().catch(() => null);
  return handle(() => studyAction(user, body && typeof body === "object" ? body : {}));
});
