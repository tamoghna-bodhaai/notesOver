import { withTeacher } from "@/lib/server/auth";
import { generateBatch } from "@/lib/server/lessons";
import { handle } from "@/lib/server/lessonRoute";
import { hasKey } from "@/lib/server/openrouter";
import { rateLimit } from "@/lib/server/queue";
import { workerStatus } from "@/lib/server/renderer";
import { usageLimitExemption } from "@/lib/server/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/lessons/:id/generate — {itemIds: string[], force?} runs the video pipeline over the selection as one batch. */
export const POST = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const itemIds = Array.isArray(b.itemIds) ? b.itemIds.filter((x: unknown): x is string => typeof x === "string") : [];
  if (!hasKey()) return Response.json({ error: "OPENROUTER_API_KEY is not set" }, { status: 503 });
  if (!(await workerStatus()).online) return Response.json({ error: "No renderer is online. Start the worker (npm run worker:dev) and try again." }, { status: 503 });
  if (!usageLimitExemption(user.platformRole) && !(await rateLimit(user.id, "lesson-batches", 10, 3600))) return Response.json({ error: "You've started a lot of batches this hour. Try again a little later." }, { status: 429 });
  return handle(() => generateBatch(user.id, id, itemIds, { force: b.force === true }), 202);
});
