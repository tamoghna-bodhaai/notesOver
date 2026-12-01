import { withUser } from "@/lib/server/auth";
import { getJob, jobState } from "@/lib/server/jobs";
import { safeId } from "@/lib/server/paths";
import { newRedis, progressChannel } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/videos/:id/events — Server-Sent Events: the job state whenever the worker reports progress. */
export const GET = withUser<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = safeId((await params).id);
  if (!id || !(await getJob(user.id, id))) return new Response("Not found", { status: 404 });
  const sub = newRedis();
  const enc = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = async () => {
        if (closed) return;
        const st = await jobState(user.id, id).catch(() => null);
        if (!closed) ctrl.enqueue(enc.encode(`data: ${JSON.stringify(st)}\n\n`));
      };
      const ping = setInterval(() => { if (!closed) ctrl.enqueue(enc.encode(": ping\n\n")); }, 20_000);
      const close = () => { if (closed) return; closed = true; clearInterval(ping); void sub.quit().catch(() => {}); try { ctrl.close(); } catch {} };
      req.signal.addEventListener("abort", close);
      sub.on("message", () => void send());
      await sub.subscribe(progressChannel(user.id, id));
      await send();
    },
    cancel() { closed = true; void sub.quit().catch(() => {}); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
});
