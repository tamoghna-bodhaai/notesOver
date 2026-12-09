import { overview } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/overview — totals, this month's videos and spend, 30-day series, top spenders. */
export const GET = withAdmin(async (_req, _user, scope) => Response.json(await overview(scope)));
