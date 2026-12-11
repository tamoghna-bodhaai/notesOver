import { AdminError, endAnnouncement } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

const idOf = async (ctx: Ctx) => {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new AdminError("Announcement not found.", 404);
  return id;
};

/** PATCH /api/admin/announcements/:id — {end: true} ends it now (it disappears from everyone's bell). */
export const PATCH = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  const b = await body(req);
  if (b.end !== true) throw new AdminError("Nothing to change.");
  await endAnnouncement(user, scope, await idOf(ctx), req);
  return Response.json({ ok: true });
});

/** DELETE /api/admin/announcements/:id — remove it entirely. */
export const DELETE = withAdmin<Ctx>(async (req, user, scope, ctx) => {
  await endAnnouncement(user, scope, await idOf(ctx), req, true);
  return Response.json({ ok: true });
});
