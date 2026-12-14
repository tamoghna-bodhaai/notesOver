import { Readable } from "node:stream";
import { withTeacher } from "@/lib/server/auth";
import { LessonError, lessonDownloads } from "@/lib/server/lessons";
import * as storage from "@/lib/server/storage";
import { zipStream } from "@/lib/server/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/lessons/:id/download: every finished video, numbered in teaching order, as one .zip for offline use. */
export const GET = withTeacher<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  try {
    const { title, files } = await lessonDownloads(user.id, id);
    if (!files.length) return Response.json({ error: "No videos are ready to download yet." }, { status: 409 });
    const zip = zipStream(files.map((f) => ({ name: f.name, open: () => storage.getStream(f.key) })));
    const filename = `${title}.zip`;
    return new Response(Readable.toWeb(Readable.from(zip)) as ReadableStream, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof LessonError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
});
