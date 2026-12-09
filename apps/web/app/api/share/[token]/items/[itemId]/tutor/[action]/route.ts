import { scenesOf } from "@/lib/server/jobs";
import { itemTutorId, lessonItemVideo, sharedLessonAccess } from "@/lib/server/lessons";
import { reportTutorUsage, startTutorSession } from "@/lib/server/tutor";
import { clearTutorHistory, listTutorHistory, saveTutorHistory } from "@/lib/server/tutorHistory";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ token: string; itemId: string; action: string }> };

async function handle(req: Request, { params }: Ctx) {
  const { token, itemId, action } = await params;
  const access = await sharedLessonAccess(token);
  if (!access?.studentId) return Response.json({ error: "This student invite is unavailable." }, { status: 404 });

  const { studentId, lesson } = access;
  const job = await lessonItemVideo(lesson.id, itemId, true);
  if (!job) return Response.json({ error: "Video not found." }, { status: 404 });

  const id = itemTutorId(studentId, itemId, job);
  if (action === "video" && req.method === "GET") return Response.json({ id, scenes: scenesOf(job, true) ?? [] });
  if (new URL(req.url).searchParams.get("videoId") !== id) {
    return Response.json({ error: "This lesson video has changed. Reopen it to ask the tutor." }, { status: 409 });
  }
  if (action === "history") {
    if (req.method === "GET") return Response.json({ chats: await listTutorHistory(studentId, id) });
    if (req.method === "POST") return saveTutorHistory(studentId, id, await req.json().catch(() => null));
    if (req.method === "DELETE") return clearTutorHistory(studentId, id);
  }
  if (req.method === "POST") {
    if (action === "session") return startTutorSession(studentId, id, job, (await req.json().catch(() => null)) ?? {});
    if (action === "usage") return reportTutorUsage(studentId, id, await req.json().catch(() => null));
  }
  return Response.json({ error: "Not found" }, { status: 404 });
}

async function privateResponse(req: Request, ctx: Ctx) {
  const response = await handle(req, ctx);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const GET = privateResponse;
export const POST = privateResponse;
export const DELETE = privateResponse;
