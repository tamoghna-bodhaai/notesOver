"use client";
import { useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { GrowingSprout } from "@/components/GrowingSprout";
import { Button } from "@/components/ui";
import { deleteVideo, pauseVideo, retryVideo } from "@/lib/store";
import { videoProgress } from "@/lib/videoProgress";
import type { Video } from "@/lib/types";

/**
 * A video while it is made, in the frame it will play in: a growing sprout, one plain line and the time left.
 * How it is built (scenes, steps, retries) stays out of sight.
 */
export function VideoGrowing({ video, now, heading, onDeleted }: { video: Video; now: number; /** Title and settings, shown under the frame. */ heading?: ReactNode; onDeleted?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setActionError(null);
    try { await fn(); } catch (e) { setActionError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const paused = video.status === "paused";
  const p = videoProgress(video, now);
  const title = paused ? "Paused" : p.slow ? "Still growing" : "Your video is growing";
  const line = paused ? "Carry on whenever you’re ready." : p.slow ? "This one needs a little longer. You don’t need to do anything." : p.line;
  return (
    <div className="flex flex-col gap-3 md:gap-4 min-w-0">
      <section aria-label="Video progress" className="w-full min-h-[216px] md:min-h-[340px] md:aspect-video rounded-[20px] border border-subtle bg-surface p-4 md:p-6 flex flex-col items-center justify-center gap-3 md:gap-4 text-center">
        <GrowingSprout leaves={p.leaves} still={paused} className="h-[88px] md:h-[190px] w-auto" />
        <div role="status">
          <p className="t-h1">{title}</p>
          <p className="mt-1 text-fg2 text-pretty">{line}</p>
        </div>
        <div role="progressbar" aria-label="Video progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct} className="h-1 w-[min(260px,70%)] overflow-hidden rounded-full bg-subtle">
          <div className={`h-full rounded-full transition-[width] duration-[1200ms] ease-smooth ${paused ? "bg-fg3" : "bg-blue"}`} style={{ width: `${p.pct}%` }} />
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-48">
          {heading}
          <p className={`t-small text-fg2 ${heading ? "mt-1.5" : ""}`}>{paused ? "Your finished steps are saved." : `${p.time ? `${p.time}. ` : ""}You can leave, and we’ll tell you when it’s ready.`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {video.mode === "server" && (paused
            ? <Button disabled={busy} onClick={() => run(() => retryVideo(video.id))}><Play size={18} aria-hidden />Carry on</Button>
            : <Button variant="secondary" disabled={busy} onClick={() => run(() => pauseVideo(video.id))}><Pause size={18} aria-hidden />{busy ? "Pausing…" : "Pause"}</Button>)}
          {video.mode === "server" && paused && onDeleted && <Button variant="destructive" disabled={busy} onClick={() => run(async () => { await deleteVideo(video.id); onDeleted(); })}>Delete</Button>}
        </div>
      </div>
      {actionError && <p role="alert" className="t-small text-red">{actionError}</p>}
      {video.url && <details className="t-small"><summary className="cursor-pointer text-blue">Watch the previous version</summary><video controls preload="metadata" src={video.url} className="mt-2 w-full rounded-[20px]" /></details>}
    </div>
  );
}
