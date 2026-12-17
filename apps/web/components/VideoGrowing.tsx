"use client";
import { useState } from "react";
import { Bell, Check, Loader2, Pause, Play, Wrench } from "lucide-react";
import { Button, ButtonLink, Card } from "@/components/ui";
import { SceneThumb } from "@/components/SceneThumb";
import { Stepper } from "@/components/Stepper";
import { deleteVideo, pauseVideo, retryVideo } from "@/lib/store";
import type { Video } from "@/lib/types";

/** A video while it is made: the steps, the time left, pause/resume and each scene as it grows. */
export function VideoGrowing({ video, now, leave, onDeleted }: { video: Video; now: number; leave?: { href: string; label: string }; onDeleted?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setActionError(null);
    try { await fn(); } catch (e) { setActionError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const remaining = Math.round(video.etaSeconds - (now - video.startedAt) / 1000);
  const paused = video.status === "paused";
  return (
    <div className="@container"><div className="grid @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 @2xl:gap-10">
      <div>
        <Stepper video={video} />
        {video.url && <details className="my-3"><summary>Watch previous export</summary><video controls preload="metadata" src={video.url} className="w-full" /></details>}
        <p className="t-small text-fg2 mt-2" aria-live="polite">{paused ? "Paused. Finished steps are saved, so resuming picks up where it stopped." : remaining <= 0 ? "Almost there…" : `About ${remaining < 60 ? `${remaining} s` : `${Math.ceil(remaining / 60)} min`} left`}</p>
        {video.mode === "server" && (
          <div className="mt-4 flex flex-col gap-2">
            <div className="flex gap-2 flex-wrap">
              {paused
                ? <Button disabled={busy} onClick={() => run(() => retryVideo(video.id))}><Play size={18} />Resume</Button>
                : <Button variant="secondary" disabled={busy} onClick={() => run(() => pauseVideo(video.id))}><Pause size={18} />{busy ? "Pausing…" : "Pause"}</Button>}
              {paused && onDeleted && <Button variant="destructive" disabled={busy} onClick={() => run(async () => { await deleteVideo(video.id); onDeleted(); })}>Delete</Button>}
            </div>
            {actionError && <p role="alert" className="t-small text-red">{actionError}</p>}
          </div>
        )}
        {!paused && <Card className="mt-4 p-4 flex items-center gap-3">
          <Bell size={20} strokeWidth={1.75} className="text-fg2 shrink-0" />
          <p className="t-small text-fg2 flex-1">You can leave this page; the video keeps rendering. Keep xplAIn open in a tab to get a notification when it&apos;s ready.</p>
          {leave && <ButtonLink href={leave.href} variant="ghost">{leave.label}</ButtonLink>}
        </Card>}
      </div>
      <div>
        <h2 className="t-caption text-fg3 mb-3">Scenes</h2>
        <div className="grid grid-cols-2 gap-3">
          {video.scenes.map((s0) => { const s = paused && s0.status !== "done" ? { ...s0, status: "pending" as const } : s0; return (
            <div key={s.idx} className={`rounded-[10px] border overflow-hidden transition-colors ${s.status === "rendering" ? "border-blue glow-blue" : s.status === "retrying" ? "border-yellow glow-yellow" : "border-subtle"}`}>
              <div className="aspect-video thumb grid place-items-center relative">
                {s.status === "done" ? (
                  <SceneThumb idx={s.idx} />
                ) : s.status === "pending" ? <span className="t-caption text-fg3">{paused ? "Paused" : "Waiting"}</span> : s.status === "retrying" ? <Wrench className="text-yellow" size={20} /> : <Loader2 className="text-blue animate-spin" size={20} />}
              </div>
              <div className="px-3 py-2 flex items-center gap-1.5 bg-surface">
                {s.status === "done" && <Check size={14} className="text-teal shrink-0" aria-label="Done" />}
                <span className="t-small truncate">{s.idx + 1}. {s.title}</span>
              </div>
            </div>
          ); })}
        </div>
      </div>
    </div></div>
  );
}
