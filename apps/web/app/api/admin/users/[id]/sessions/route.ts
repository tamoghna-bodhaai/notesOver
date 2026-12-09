import { revokeSessions } from "@/lib/server/admin";
import { withAdmin } from "@/lib/server/adminRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/admin/users/:id/sessions — sign the user out on every device. */
export const DELETE = withAdmin<Ctx>(async (req, user, scope, ctx) => Response.json({ revoked: await revokeSessions(user, scope, (await ctx.params).id, req) }));
