import { safeId } from "@/lib/server/paths";
import { logUsage } from "@/lib/server/tutor";

export const runtime = "nodejs";

/** POST /api/videos/:id/tutor/usage {tokensIn, tokensOut} — record a finished tutor session in the cost ledger. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = safeId((await params).id);
  const b = await req.json().catch(() => ({}));
  const n = (v: unknown) => (typeof v === "number" && v >= 0 && v < 1e8 ? Math.round(v) : 0);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  const tin = n(b.tokensIn), tout = n(b.tokensOut);
  if (tin || tout) await logUsage(id, tin, tout).catch(() => {});
  return Response.json({ ok: true });
}
