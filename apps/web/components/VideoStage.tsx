"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Player } from "@/components/Player";
import { StoryboardReview } from "@/components/StoryboardReview";
import { VideoGrowing } from "@/components/VideoGrowing";
import { Button, MathText } from "@/components/ui";
import { lengthLabel, styleWithExamples } from "@/lib/labels";
import { presetById } from "@/lib/presets";
import { inStudentApp } from "@/lib/workspace";
import { liveVideo, persistIfDone, regenerateScene, retryVideo, useStore } from "@/lib/store";
import type { Video } from "@/lib/types";

export type StageVersion = { id: string; label: string };

/** A video in a chat, ticking while it is made. */
export function useLiveVideo(id: string | undefined): Video | undefined {
  const raw = useStore((s) => s.videos.find((v) => v.id === id));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!raw || raw.status === "done" || raw.status === "failed" || raw.status === "paused") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [raw?.id, raw?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = raw ? liveVideo(raw, now) : undefined;
  useEffect(() => { if (v) persistIfDone(v); }, [v?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/**
 * The chat's stage: one slot for the selected video, whatever state it is in (storyboard, growing,
 * ready, failed). It sits beside the conversation, so the video and what is said about it share the screen.
 */
export function VideoStage({ videoId, versions, onSelect, rail }: {
  videoId: string;
  versions: StageVersion[];
  onSelect: (id: string) => void;
  rail: { tutor: HTMLElement | null; history: HTMLElement | null; onTutorChange: (open: boolean) => void };
}) {
  const v = useLiveVideo(videoId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const meta = v && `${lengthLabel(v.length)} · ${styleWithExamples(v.style, v.examples)} · ${v.scenes.length} scenes${presetById(v.narrator) ? ` · ${presetById(v.narrator)!.label} (${presetById(v.narrator)!.languageLabel})` : ""}`;
  const heading = v && (
    <div className="min-w-0">
      <h2 className="text-base leading-6 font-semibold wrap-anywhere">{v.title}</h2>
      <p className="mt-0.5 t-caption text-fg3">{meta}</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 min-w-0">
      {versions.length > 1 && (
        <div role="group" aria-label="Versions" className="flex flex-wrap items-center gap-2">
          <span className="t-caption text-fg3 mr-1">Versions</span>
          {versions.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === videoId} onClick={() => onSelect(x.id)}
              className={`min-h-9 px-3.5 rounded-full t-small transition-colors ${x.id === videoId ? "bg-chip text-on-chip font-medium" : "border border-subtle text-fg2 hover:text-fg hover:border-fg3"}`}>
              {x.label}
            </button>
          ))}
        </div>
      )}

      {!v ? (
        <p className="t-small text-fg3">This video was deleted.</p>
      ) : v.status === "done" ? (
        <Player key={v.id} video={v} rail={rail} caption={heading}
          onRegenerate={inStudentApp() ? undefined : (idx, instructions) => regenerateScene(v.id, idx, instructions)} />
      ) : v.status === "running" && v.stage === "review" ? (
        <StoryboardReview key={v.id} video={v} />
      ) : v.status === "failed" ? (
        <div className="rounded-[20px] border border-red/40 bg-red/5 p-5 flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="text-red shrink-0 mt-0.5" size={20} aria-hidden />
            <div className="min-w-0">
              <p className="font-medium">This video hit a problem</p>
              <div className="t-small text-fg2 mt-1 overflow-x-auto"><MathText text={v.error || "Something went wrong while rendering."} /></div>
            </div>
          </div>
          {v.mode === "server" && (
            <Button className="self-start" disabled={busy} onClick={async () => {
              setBusy(true); setError("");
              try { await retryVideo(v.id); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
            }}><RotateCcw size={18} />Try again</Button>
          )}
          {error && <p role="alert" className="t-small text-red">{error}</p>}
          <p className="t-small text-fg3">Finished steps are saved, so trying again picks up where it stopped.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {heading}
          <VideoGrowing video={v} now={Date.now()} />
        </div>
      )}
    </div>
  );
}
