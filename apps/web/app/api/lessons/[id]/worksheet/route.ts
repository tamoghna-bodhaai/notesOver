import { withUser } from "@/lib/server/auth";
import { worksheetSource } from "@/lib/server/exports";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/lessons/:id/worksheet: questions that can go on a worksheet, grouped, and whether each has a solution. */
export const GET = withUser<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => worksheetSource(user.id, id));
});
