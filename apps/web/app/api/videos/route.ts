import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createJob, jobState, runDir } from "@/lib/server/jobs";
import { VIDEOS_DIR, readJSON } from "@/lib/server/paths";
import { safeId } from "@/lib/server/paths";
import { rendererAvailable } from "@/lib/server/renderer";
import { hasKey } from "@/lib/server/openrouter";

export const runtime = "nodejs";

/** POST /api/videos — {id, problem, answer?, length, style}. Starts plan → script → worker in the background. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const id = safeId(b.id);
  if (!id || typeof b.problem !== "string" || !b.problem.trim()) return Response.json({ error: "Missing id or problem" }, { status: 400 });
  if (!hasKey()) return Response.json({ error: "OPENROUTER_API_KEY is not set" }, { status: 503 });
  if (b.problem.length > 60_000) return Response.json({ error: "Split questions longer than 60,000 characters before rendering." }, { status: 413 });
  if (b.answer != null && typeof b.answer !== "string") return Response.json({ error: "The given answer must be text." }, { status: 400 });
  if (!(await rendererAvailable())) return Response.json({ error: "The isolated renderer could not start. Check the worker installation and Linux user namespace support." }, { status: 503 });
  try {
    await createJob(id, { problem: b.problem, review: b.review === true, answer: b.answer || undefined, length: String(b.length || "medium"), style: String(b.style || "intuitive"), narrator: typeof b.narrator === "string" ? b.narrator : "clone", instructions: typeof b.instructions === "string" ? b.instructions.slice(0, 1000) : undefined });
    return Response.json({ ok: true }, { status: 202 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 });
  }
}

export const dynamic = "force-dynamic";

/** GET /api/videos — every video job on disk, so the client can restore its library if browser storage was lost. */
export async function GET() {
  const ids = await readdir(VIDEOS_DIR).catch(() => [] as string[]);
  const out = await Promise.all(ids.filter((id) => safeId(id) === id).map(async (id) => {
    const [st, req, info] = await Promise.all([
      jobState(id),
      readJSON<{ problem: string; answer?: string; length?: string; style?: string; narrator?: string; instructions?: string }>(path.join(runDir(id), "request.json")),
      stat(runDir(id)).catch(() => null),
    ]);
    if (!st || !req?.problem) return null;
    return { id, ...st, problem: req.problem, answer: req.answer, length: req.length, style: req.style, narrator: req.narrator, instructions: req.instructions, createdAt: info ? Math.round(info.birthtimeMs || info.mtimeMs) : Date.now() };
  }));
  return Response.json({ videos: out.filter(Boolean).sort((a, b) => b!.createdAt - a!.createdAt) });
}
