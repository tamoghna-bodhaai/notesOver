import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { addFile } from "@/lib/server/corpus";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/corpora/:id/files — multipart `file` (PDF, image, Word or text). The worker reads it; poll GET /api/corpora/:id. */
export const POST = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  if (!(await rateLimit(user.id, "corpus-files", 60, 3600))) return Response.json({ error: "You've added a lot of files this hour. Try again later." }, { status: 429 });
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "The upload didn't arrive complete. Use a file under 30 MB and try again." }, { status: 400 });
  return handle(() => addFile(user.id, id, file), 202);
});
