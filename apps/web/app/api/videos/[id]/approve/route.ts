import { approveJob } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = safeId((await params).id);
  if (!id) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    const body = await req.text();
    await approveJob(id, body.trim() ? JSON.parse(body).scenes : undefined);
    return Response.json({ ok: true }, { status: 202 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 });
  }
}
