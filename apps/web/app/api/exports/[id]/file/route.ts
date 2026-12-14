import { withTeacher } from "@/lib/server/auth";
import { getExport } from "@/lib/server/exports";
import { LessonError } from "@/lib/server/lessons";
import * as storage from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** GET /api/exports/:id/file: the finished file. ?inline=1 shows a PDF in the preview frame; otherwise it downloads. */
export const GET = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  try {
    const ex = await getExport(user.id, id);
    if (ex.status !== "done" || !ex.key) return Response.json({ error: "This file isn't ready yet." }, { status: 409 });
    const inline = new URL(req.url).searchParams.get("inline") === "1" && ex.format === "pdf";
    return Response.redirect(await storage.presignGet(ex.key, { contentType: TYPES[ex.format], download: inline ? undefined : ex.filename }), 302);
  } catch (e) {
    if (e instanceof LessonError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
});
