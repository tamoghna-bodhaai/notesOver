import { withTeacher } from "@/lib/server/auth";
import { handle } from "@/lib/server/lessonRoute";
import { createCorpus, listCorpora } from "@/lib/server/corpus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/corpora: textbooks & notes this teacher can write lessons from, their own and their school's. */
export const GET = withTeacher(async (_req, user) => handle(async () => ({ corpora: await listCorpora(user.id) })));

/** POST /api/corpora {name, board?, grade?, subject?}: an empty material; add files next. */
export const POST = withTeacher(async (req, user) => {
  const body = await req.json().catch(() => ({}));
  return handle(() => createCorpus(user.id, body), 201);
});
