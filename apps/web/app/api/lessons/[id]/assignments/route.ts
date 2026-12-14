import { withTeacher } from "@/lib/server/auth";
import { listAssignments, setAssignments } from "@/lib/server/enrollments";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

/** GET — the teacher's students, with who has this lesson and their progress. */
export const GET = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(async () => ({ students: await listAssignments(user.id, id) }));
});

/** PUT — {studentIds}: exactly these students have the lesson (ones who saved it from an invite link keep it). */
export const PUT = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const b = await req.json().catch(() => null);
  return handle(() => setAssignments(user, id, b?.studentIds));
});
