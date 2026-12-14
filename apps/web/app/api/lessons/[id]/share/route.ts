import { withTeacher } from "@/lib/server/auth";
import { setSharing } from "@/lib/server/lessons";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/lessons/:id/share — {on: boolean} → {token}. Turning it off revokes the old link. */
export const POST = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  return handle(async () => ({ token: await setSharing(user.id, id, b.on !== false) }));
});
