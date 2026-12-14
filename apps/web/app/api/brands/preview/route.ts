import { withTeacher } from "@/lib/server/auth";
import { createBrandPreview } from "@/lib/server/exports";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/brands/preview {brand}: a sample worksheet typeset in an unsaved branding. Poll /api/exports/:id. */
export const POST = withTeacher(async (req, user) => {
  const body = await req.json().catch(() => null);
  return handle(() => createBrandPreview(user.id, body), 202);
});
