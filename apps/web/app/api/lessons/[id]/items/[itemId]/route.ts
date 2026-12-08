import { withUser } from "@/lib/server/auth";
import { deleteItem, updateItem } from "@/lib/server/lessons";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; itemId: string }> };

/** PATCH /api/lessons/:id/items/:itemId — {text?, answer?, solution?} for a problem item. */
export const PATCH = withUser<Ctx>(async (req, user, { params }) => {
  const { id, itemId } = await params;
  const b = await req.json().catch(() => ({}));
  return handle(() => updateItem(user.id, id, itemId, b));
});

export const DELETE = withUser<Ctx>(async (_req, user, { params }) => {
  const { id, itemId } = await params;
  return handle(() => deleteItem(user.id, id, itemId));
});
