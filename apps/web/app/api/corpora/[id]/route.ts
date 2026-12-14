import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { deleteCorpus, getCorpus, reviewText, updateCorpus } from "@/lib/server/corpus";
import { rateLimit } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  if (new URL(_req.url).searchParams.has("review")) return handle(() => reviewText(user.id, id));
  return handle(() => getCorpus(user.id, id));
});

/** PATCH /api/corpora/:id {name?, board?, grade?, subject?, style?, shared?, detectStyle?}. Owner only. */
export const PATCH = withTeacher<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) ?? {};
  if (body.detectStyle && !(await rateLimit(user.id, "corpus-style", 20, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  return handle(() => updateCorpus(user.id, id, body));
});

export const DELETE = withTeacher<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => deleteCorpus(user.id, id));
});
