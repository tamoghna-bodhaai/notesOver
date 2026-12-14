import { withUser } from "@/lib/server/auth";
import { endEnrollment, respondToEnrollment } from "@/lib/server/enrollments";
import { handle } from "@/lib/server/lessonRoute";
import { LessonError } from "@/lib/server/lessons";

export const runtime = "nodejs";

/** POST /api/student/enrollments — {teacherId, action: "accept" | "decline" | "leave"} */
export const POST = withUser(async (req, user) => {
  if (user.role !== "student") return Response.json({ error: "This is for student accounts." }, { status: 403 });
  const b = await req.json().catch(() => null);
  return handle(() => {
    const teacherId = String(b?.teacherId ?? "");
    if (b?.action === "leave") return endEnrollment(teacherId, user.id);
    if (b?.action === "accept" || b?.action === "decline") return respondToEnrollment(user, teacherId, b.action === "accept");
    throw new LessonError("Choose accept, decline or leave.");
  });
});
