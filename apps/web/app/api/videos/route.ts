import { withUser } from "@/lib/server/auth";
import { createJob, jobState, listJobs, type JobRequest } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";
import { hasKey } from "@/lib/server/openrouter";
import { rateLimit } from "@/lib/server/queue";
import { workerStatus } from "@/lib/server/renderer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/videos — {id, problem, answer?, length, style}. Queues plan → script → render on the worker. */
export const POST = withUser(async (req, user) => {
  const b = await req.json().catch(() => ({}));
  const id = safeId(b.id);
  if (!id || typeof b.problem !== "string" || !b.problem.trim()) return Response.json({ error: "Missing id or problem" }, { status: 400 });
  if (!hasKey()) return Response.json({ error: "OPENROUTER_API_KEY is not set" }, { status: 503 });
  if (b.problem.length > 60_000) return Response.json({ error: "Split questions longer than 60,000 characters before rendering." }, { status: 413 });
  if (b.answer != null && typeof b.answer !== "string") return Response.json({ error: "The given answer must be text." }, { status: 400 });
  if (b.solution != null && (typeof b.solution !== "string" || b.solution.length > 60_000)) return Response.json({ error: "The supplied solution must be text under 60,000 characters." }, { status: 400 });
  if (!(await workerStatus()).online) return Response.json({ error: "No renderer is online. Start the worker (npm run worker:dev) and try again." }, { status: 503 });
  if (!(await rateLimit(user.id, "videos", 20, 3600))) return Response.json({ error: "You've started a lot of videos this hour. Try again a little later." }, { status: 429 });
  const request: JobRequest = { problem: b.problem, review: b.review === true, answer: b.answer || undefined, solution: b.solution || undefined, length: String(b.length || "medium"), style: String(b.style || "intuitive"), narrator: typeof b.narrator === "string" ? b.narrator : "clone", instructions: typeof b.instructions === "string" ? b.instructions.slice(0, 1000) : undefined };
  try {
    await createJob(user.id, id, request);
    return Response.json({ ok: true }, { status: 202 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 });
  }
});

/** GET /api/videos — every video job for this user, so the client can restore its library if browser storage was lost. */
export const GET = withUser(async (_req, user) => {
  const rows = await listJobs(user.id);
  const out = await Promise.all(rows.map(async (r) => {
    const st = await jobState(user.id, r.videoId);
    const req = r.request as JobRequest;
    if (!st || !req?.problem) return null;
    return { id: r.videoId, ...st, problem: req.problem, answer: req.answer, solution: req.solution, length: req.length, style: req.style, narrator: req.narrator, instructions: req.instructions, createdAt: r.createdAt.getTime() };
  }));
  return Response.json({ videos: out.filter(Boolean) });
});
