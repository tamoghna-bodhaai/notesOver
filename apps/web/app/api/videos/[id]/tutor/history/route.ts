import { withUser } from "@/lib/server/auth";
import { safeId } from "@/lib/server/paths";
import { tutorHistoryRequest } from "@/lib/server/tutorHistory";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

const handle = withUser<Ctx>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  return tutorHistoryRequest(req,user.id,id);
});
export const GET = handle;
export const POST = handle;
export const DELETE = handle;
