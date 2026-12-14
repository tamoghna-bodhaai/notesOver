import { withTeacher } from "@/lib/server/auth";
import { createBrand, listBrands } from "@/lib/server/brands";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/brands: the teacher's brandings, without logo bytes (lists only need names). */
export const GET = withTeacher(async (_req, user) => handle(() => listBrands(user.id)));

/** POST /api/brands: save a new branding. */
export const POST = withTeacher(async (req, user) => {
  const body = await req.json().catch(() => null);
  return handle(() => createBrand(user.id, body), 201);
});
