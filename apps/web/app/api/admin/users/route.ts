import { listUsers } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/users?q=&status=active|suspended|admins&sort=spend|videos|seen|name&page= */
export const GET = withAdmin(async (req, _user, scope) => {
  const u = new URL(req.url).searchParams;
  return Response.json(await listUsers(scope, { q: u.get("q") ?? undefined, status: u.get("status") ?? undefined, sort: u.get("sort") ?? undefined, page: Number(u.get("page")) || 1 }));
});
