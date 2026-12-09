import { auditLog } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/audit?action=auth.&user=<id>&page= */
export const GET = withAdmin(async (req, _user, scope) => {
  const u = new URL(req.url).searchParams;
  return Response.json(await auditLog(scope, { action: u.get("action") ?? undefined, userId: u.get("user") ?? undefined, page: Number(u.get("page")) || 1 }));
});
