import { cleanProfile } from "@/lib/profile";
import { audit } from "@/lib/server/audit";
import { withUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { lockedRole, ProfileError, saveProfile } from "@/lib/server/profile";

export const runtime = "nodejs";

/** GET /api/profile — what the profile form starts with, and whether the role can still change. */
export const GET = withUser(async (_req, user) => Response.json({
  role: user.role, name: user.name ?? "", board: user.board ?? "", grades: user.grades ?? [], locked: (await lockedRole(db(), user.id)) !== null,
}));

/** POST /api/profile — {role, name, board, grades}: finish sign-up, or change class and board later. */
export const POST = withUser(async (req, user) => {
  const p = cleanProfile(await req.json().catch(() => null));
  if (!p.ok) return Response.json({ error: p.error }, { status: 400 });
  try {
    const saved = await saveProfile(user.id, p.value);
    if (!user.profileCompletedAt || user.role !== p.value.role) {
      await audit({ actorId: user.id, action: "user.profile", targetType: "user", targetId: user.id, meta: { role: p.value.role }, req });
    }
    return Response.json(saved);
  } catch (e) {
    if (e instanceof ProfileError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
});
