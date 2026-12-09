import { withUser } from "@/lib/server/auth";
import { safeId } from "@/lib/server/paths";
import { clearTutorHistory, listTutorHistory, saveTutorHistory } from "@/lib/server/tutorHistory";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (_req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  return Response.json({ chats: await listTutorHistory(user.id, id) });
});

export const POST = withUser<Ctx>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  return saveTutorHistory(user.id, id, await req.json().catch(() => null));
});

export const DELETE = withUser<Ctx>(async (_req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  return clearTutorHistory(user.id, id);
});
