import { eq } from "drizzle-orm";
import { withUser } from "@/lib/server/auth";
import { db, schema } from "@/lib/server/db";
import { changeVoice, getProfile, purgeVoice } from "@/lib/server/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/voice: what's stored server-side for this user. */
export const GET = withUser(async (_req, user) => {
  const vp = await getProfile(user.id);
  const clips = (await db().select({ id: schema.voiceClips.promptId }).from(schema.voiceClips).where(eq(schema.voiceClips.userId, user.id)))
    .map((c) => c.id).filter((id) => id !== "consent");
  return Response.json({
    source: vp?.source ?? undefined,
    consent: vp?.consentKind ? { kind: vp.consentKind, at: vp.consentAt?.getTime() } : undefined,
    builtAt: vp?.builtAt?.getTime(),
    clips, reference: !!vp?.referenceKey, preview: !!vp?.previewKey,
  });
});

/** DELETE /api/voice: removes recordings, uploads, the reference clip and preview. */
export const DELETE = withUser((_req, user) => changeVoice(user.id, async () => {
  await purgeVoice(user.id);
  return Response.json({ ok: true });
}));
