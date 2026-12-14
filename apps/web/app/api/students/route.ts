import { withTeacher } from "@/lib/server/auth";
import { endEnrollment, listRoster, requestEnrollments } from "@/lib/server/enrollments";
import { handle } from "@/lib/server/lessonRoute";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/students — the teacher's student list, including requests still waiting. */
export const GET = withTeacher((_req, user) => handle(async () => ({ students: await listRoster(user.id) })));

/** POST /api/students — {codes: string[]}: ask students to join, by student ID. → {results: [{code, result}]} */
export const POST = withTeacher(async (req, user) => {
  if (!(await rateLimit(user.id, "enroll", 60, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  const b = await req.json().catch(() => null);
  return handle(async () => ({ results: await requestEnrollments(user, b?.codes) }));
});

/** DELETE /api/students — {studentId}: take a student off the list, or withdraw a request. */
export const DELETE = withTeacher(async (req, user) => {
  const b = await req.json().catch(() => null);
  return handle(() => endEnrollment(user.id, String(b?.studentId ?? "")));
});
