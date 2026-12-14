import { withTeacher } from "@/lib/server/auth";
import { createLessonExport } from "@/lib/server/exports";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/lessons/:id/exports {kind?, name?, brandId, variant, format, itemIds, options:{studentLine, answerSpace}}
 * → {id, status, unsolved}. An identical earlier request returns its file at once; otherwise poll /api/exports/:id.
 */
export const POST = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => createLessonExport(user.id, id, body), 202);
});
