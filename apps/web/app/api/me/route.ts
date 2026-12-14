import { withUser } from "@/lib/server/auth";
import { adminScope } from "@/lib/server/admin";
import { env } from "@/lib/server/env";
import { effectiveLimits, monthUsage, nextReset } from "@/lib/server/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/me — the signed-in user (the demo user while AUTH_MODE=demo), admin access, and this month's video count against its cap. Costs are admin-only. */
export const GET = withUser(async (_req, user) => {
  const [scope, usage, limits] = await Promise.all([adminScope(user), monthUsage(user.id), effectiveLimits(user.id)]);
  return Response.json({ user, authMode: env().AUTH_MODE, canAdmin: Boolean(scope), usage: { videos: usage.videos }, limits: { monthlyVideos: limits.monthlyVideos, resetsOn: nextReset() } });
});
