import { withTeacher } from "@/lib/server/auth";
import { getExport } from "@/lib/server/exports";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/exports/:id: {status: queued|rendering|done|failed, error, filename, format}. */
export const GET = withTeacher<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(async () => {
    const { key: _key, ...rest } = await getExport(user.id, id);
    return rest;
  });
});
