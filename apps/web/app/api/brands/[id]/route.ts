import { withUser } from "@/lib/server/auth";
import { deleteBrand, getBrand, updateBrand } from "@/lib/server/brands";
import { handle } from "@/lib/server/lessonRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => getBrand(user.id, id));
});

export const PUT = withUser<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return handle(() => updateBrand(user.id, id, body));
});

export const DELETE = withUser<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return handle(() => deleteBrand(user.id, id));
});
