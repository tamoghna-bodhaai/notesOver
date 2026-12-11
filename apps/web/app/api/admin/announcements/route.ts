import { createAnnouncement, listAnnouncements } from "@/lib/server/admin";
import { body, withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/announcements — what this admin has sent or can manage, with reach and read counts. */
export const GET = withAdmin(async (_req, user, scope) => Response.json({ announcements: await listAnnouncements(scope, user.id) }));

/**
 * POST /api/admin/announcements — {title, body?, href?, kind?: update|feature|maintenance|important,
 *   audience: all|org|users, orgId? (org), contacts? (users: emails/phones), startsAt?, endsAt?}
 */
export const POST = withAdmin(async (req, user, scope) => {
  const id = await createAnnouncement(user, scope, await body(req), req);
  return Response.json({ id }, { status: 201 });
});
