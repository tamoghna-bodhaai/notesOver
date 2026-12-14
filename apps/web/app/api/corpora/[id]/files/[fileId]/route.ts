import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { deleteFile, retryFile } from "@/lib/server/corpus";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; fileId: string }> };

/** POST /api/corpora/:id/files/:fileId: read a failed file again, from the page where it stopped. */
export const POST = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, fileId } = await params;
  if (!(await rateLimit(user.id, "corpus-files", 60, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  return handle(() => retryFile(user.id, id, fileId), 202);
});

export const DELETE = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, fileId } = await params;
  return handle(() => deleteFile(user.id, id, fileId));
});
