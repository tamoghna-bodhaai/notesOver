import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { deleteFile, reviewSource, readPictures, retryFile } from "@/lib/server/corpus";
import { LessonError } from "@/lib/server/lessons";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; fileId: string }> };

export const GET = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, fileId } = await params;
  try {
    const bytes = await reviewSource(user.id, id, fileId);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "application/octet-stream", "Content-Disposition": "attachment",
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (e) {
    return Response.json({ error: "Source unavailable." }, { status: e instanceof LessonError ? e.status : 500 });
  }
});

/** POST /api/corpora/:id/files/:fileId: read a failed file again, from the page where it stopped. */
export const POST = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, fileId } = await params;
  if (!(await rateLimit(user.id, "corpus-files", 60, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  if (new URL(_req.url).searchParams.has("pictures")) return handle(() => readPictures(user.id, id, fileId), 202);
  return handle(() => retryFile(user.id, id, fileId), 202);
});

export const DELETE = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id, fileId } = await params;
  return handle(() => deleteFile(user.id, id, fileId));
});
