import { withUser } from "@/lib/server/auth";
import { audienceFor, createJob, jobState, listJobs, type JobRequest } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";
import { hasKey } from "@/lib/server/openrouter";
import { rateLimit } from "@/lib/server/queue";
import { workerStatus } from "@/lib/server/renderer";
import { QuotaError, releaseVideos, reserveVideos, usageLimitExemption } from "@/lib/server/usage";
import { figureSourceKind, MAX_PROBLEM_FIGURES, MAX_SOURCE_BYTES, problemFigureSchema } from "@/lib/problem-figures";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/videos — JSON request, or multipart with the same request and an original figure source. */
export const POST = withUser(async (req, user) => {
  const form = req.headers.get("content-type")?.startsWith("multipart/form-data") ? await req.formData().catch(() => null) : null;
  const b = (form
    ? await new Response(String(form.get("request") ?? "")).json().catch(() => ({}))
    : await req.json().catch(() => ({}))) ?? {};
  const id = safeId(b.id);
  if (!id || typeof b.problem !== "string" || !b.problem.trim()) return Response.json({ error: "Missing id or problem" }, { status: 400 });
  if (!hasKey()) return Response.json({ error: "OPENROUTER_API_KEY is not set" }, { status: 503 });
  if (b.problem.length > 60_000) return Response.json({ error: "Split questions longer than 60,000 characters before rendering." }, { status: 413 });
  if (b.answer != null && typeof b.answer !== "string") return Response.json({ error: "The given answer must be text." }, { status: 400 });
  if (b.solution != null && (typeof b.solution !== "string" || b.solution.length > 60_000)) return Response.json({ error: "The supplied solution must be text under 60,000 characters." }, { status: 400 });
  if (b.studyText != null && (typeof b.studyText !== "string" || !b.studyText.trim() || b.studyText.length > 60_000)) return Response.json({ error: "The opening card needs study text under 60,000 characters." }, { status: 400 });
  const source = form?.get("source");
  let introSource: File | undefined;
  let introFigures: JobRequest["introFigures"];
  if (source != null || b.figures != null) {
    const kind = source instanceof File ? figureSourceKind(source) : undefined;
    if (!(source instanceof File) || !kind || !source.size) return Response.json({ error: "Use an image or PDF for the original figures." }, { status: 400 });
    if (source.size > MAX_SOURCE_BYTES) return Response.json({ error: "The figure source is larger than 15 MB." }, { status: 413 });
    const parsed = problemFigureSchema.array().min(1).max(MAX_PROBLEM_FIGURES).safeParse(b.figures);
    if (!parsed.success || (kind === "image" && parsed.data.some((figure) => figure.page !== 1))) {
      return Response.json({ error: "The original figures have invalid crop coordinates." }, { status: 400 });
    }
    introSource = source;
    introFigures = { kind, crops: parsed.data };
  }
  if (!(await workerStatus()).online) return Response.json({ error: user.role === "student" ? "Videos can't be made right now. Try again in a few minutes." : "No renderer is online. Start the worker (npm run worker:dev) and try again." }, { status: 503 });
  if (!usageLimitExemption(user.platformRole) && !(await rateLimit(user.id, "videos", 20, 3600))) return Response.json({ error: "You've started a lot of videos this hour. Try again a little later." }, { status: 429 });
  // Videos are made straight away unless a teacher asked to check the script. Every script is still checked automatically:
  // an unconfirmed one waits for the teacher to fix it, and fails for students, who can't edit it.
  const request: JobRequest = { problem: b.problem, studyText: b.studyText?.trim(), review: b.review === true && user.role !== "student", askIfUnsure: user.role !== "student", answer: b.answer || undefined, solution: b.solution || undefined, length: String(b.length || "medium"), style: String(b.style || "intuitive"), examples: b.examples === true || undefined, narrator: typeof b.narrator === "string" ? b.narrator : undefined, instructions: typeof b.instructions === "string" ? b.instructions.slice(0, 1000) : undefined, audience: audienceFor(user) };
  try { await reserveVideos(user.id, [id]); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: e instanceof QuotaError ? 402 : 409 }); }
  try {
    await createJob(user.id, id, { ...request, introFigures }, { introSource });
    return Response.json({ ok: true }, { status: 202 });
  } catch (e) {
    await releaseVideos(user.id, [id]);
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
    return { id: r.videoId, ...st, problem: req.problem, answer: req.answer, solution: req.solution, length: req.length, style: req.style, examples: req.examples, narrator: req.narrator, instructions: req.instructions, createdAt: r.createdAt.getTime() };
  }));
  return Response.json({ videos: out.filter(Boolean) });
});
