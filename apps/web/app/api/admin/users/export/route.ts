import { listUsers } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";
import { audit } from "@/lib/server/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote every cell; neutralise spreadsheet formulas.
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

/** GET /api/admin/users/export — CSV of the users in scope with this month's and lifetime usage. */
export const GET = withAdmin(async (req, user, scope) => {
  const u = new URL(req.url).searchParams;
  const { users } = await listUsers(scope, { q: u.get("q") ?? undefined, status: u.get("status") ?? undefined, sort: u.get("sort") ?? undefined, limit: 500 });
  const head = ["id", "name", "email", "phone", "status", "platform_role", "organizations", "created_at", "last_seen_at", "videos_this_month", "video_limit", "video_limit_source", "usd_this_month", "videos_total", "usd_total", "lessons"];
  const lines = users.map((r) => [r.id, r.name, r.email, r.phone, r.status, r.platformRole, r.orgs.map((o) => `${o.name} (${o.role})`).join("; "), r.createdAt, r.lastSeenAt, r.videosMonth, r.limits.monthlyVideos ?? "none", r.limits.source.videos, r.usdMonth.toFixed(4), r.videosTotal, r.usdTotal.toFixed(4), r.lessons].map(cell).join(","));
  await audit({ actorId: user.id, action: "admin.users.export", meta: { rows: users.length }, req });
  return new Response([head.join(","), ...lines].join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="xplain-users-${new Date().toISOString().slice(0, 10)}.csv"` } });
});
