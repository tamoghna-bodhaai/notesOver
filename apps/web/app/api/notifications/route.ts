import { withUser } from "@/lib/server/auth";
import { inbox, markRead } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/notifications — the inbox, unread count, and popups not shown yet (marked shown by this call). */
export const GET = withUser(async (_req, user) => Response.json(await inbox(user.id)));

/** POST /api/notifications — {read: number[] | "all"} marks notifications read. */
export const POST = withUser(async (req, user) => {
  const b = (await req.json().catch(() => ({}))) as { read?: unknown };
  const ids = b.read === "all" ? "all" : Array.isArray(b.read) ? b.read.filter((x): x is number => Number.isInteger(x)) : null;
  if (!ids || (ids !== "all" && !ids.length)) return Response.json({ error: "Say which notifications to mark read." }, { status: 400 });
  await markRead(user.id, ids);
  return Response.json({ ok: true });
});
