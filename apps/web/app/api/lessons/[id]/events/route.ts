import { withTeacher } from "@/lib/server/auth";
import { lessonState, lessonVideoIds } from "@/lib/server/lessons";
import { newRedis, progressChannel } from "@/lib/server/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/lessons/:id/events — SSE: the whole lesson state whenever any of its videos reports progress.
 * Subscribes to each item's video channel; new videos from a later batch are picked up on the next refresh.
 */
export const GET = withTeacher<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  let videos: string[];
  try { videos = await lessonVideoIds(user.id, id); } catch { return new Response("Not found", { status: 404 }); }
  const sub = newRedis();
  const enc = new TextEncoder();
  let closed = false, pending: ReturnType<typeof setTimeout> | null = null;
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = async () => {
        pending = null;
        if (closed) return;
        const st = await lessonState(user.id, id).catch(() => null);
        if (closed) return;
        ctrl.enqueue(enc.encode(`data: ${JSON.stringify(st)}\n\n`));
        const fresh = (st?.items ?? []).map((i) => i.videoId).filter((v): v is string => !!v && !videos.includes(v));
        if (fresh.length) { videos.push(...fresh); await sub.subscribe(...fresh.map((v) => progressChannel(user.id, v))).catch(() => {}); }
      };
      // Many videos report at once during a batch: coalesce into one state read per 750 ms.
      const soon = () => { if (!pending) pending = setTimeout(() => void send(), 750); };
      const ping = setInterval(() => { if (!closed) ctrl.enqueue(enc.encode(": ping\n\n")); }, 20_000);
      const close = () => { if (closed) return; closed = true; clearInterval(ping); if (pending) clearTimeout(pending); void sub.quit().catch(() => {}); try { ctrl.close(); } catch {} };
      req.signal.addEventListener("abort", close);
      sub.on("message", soon);
      if (videos.length) await sub.subscribe(...videos.map((v) => progressChannel(user.id, v)));
      await send();
    },
    cancel() { closed = true; void sub.quit().catch(() => {}); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
});
