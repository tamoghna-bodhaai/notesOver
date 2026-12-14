import { withTeacher } from "@/lib/server/auth";
import { worksheetSource } from "@/lib/server/exports";
import { handle } from "@/lib/server/lessonRoute";
import { worksheetKind } from "@/lib/worksheetExport";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/lessons/:id/worksheet: questions that can go on a worksheet, grouped, and whether each has a solution. */
export const GET = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  const kind = worksheetKind(new URL(req.url).searchParams.get("kind"));
  return handle(() => worksheetSource(user.id, id, kind));
});
