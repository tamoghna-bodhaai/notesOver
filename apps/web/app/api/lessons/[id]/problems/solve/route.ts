import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { solveAdditionalProblems } from "@/lib/server/lessons";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => solveAdditionalProblems(user.id, id, body?.itemIds, req.signal));
});
