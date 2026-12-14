import { withTeacher } from "@/lib/server/auth";
import { createStudentInvite, listStudentInvites, updateStudentInvite } from "@/lib/server/lessonInvites";
import { handle } from "@/lib/server/lessonRoute";
import { LessonError } from "@/lib/server/lessons";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => listStudentInvites(user.id, id));
});

export const POST = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => createStudentInvite(user.id, id, body?.name), 201);
});

export const PATCH = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => {
    if (typeof body?.studentId !== "string" || typeof body.active !== "boolean") throw new LessonError("Student and link status are required.");
    return updateStudentInvite(user.id, id, body.studentId, body.active);
  });
});
