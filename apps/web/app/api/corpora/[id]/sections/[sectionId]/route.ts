import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { getSection } from "@/lib/server/corpus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/corpora/:id/sections/:sectionId → {text}: what was read from those pages. */
export const GET = withTeacher<{ params: Promise<{ id: string; sectionId: string }> }>(async (_req, user, { params }) => {
  const { id, sectionId } = await params;
  return handle(() => getSection(user.id, id, sectionId));
});
