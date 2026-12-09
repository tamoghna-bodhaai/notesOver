import { withUser } from "@/lib/server/auth";
import { safeId } from "@/lib/server/paths";
import { reportTutorUsage } from "@/lib/server/tutor";

export const runtime = "nodejs";

export const POST = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  return reportTutorUsage(user.id, id, await req.json().catch(() => null));
});
