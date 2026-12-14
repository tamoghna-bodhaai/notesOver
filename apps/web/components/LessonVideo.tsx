"use client";
import { useEffect, useState } from "react";
import { Player } from "@/components/Player";
import type { Scene } from "@/lib/types";

type Props = { expectedId?: string; caption?: React.ReactNode; itemId: string; title: string; ink?: boolean; onPlayed?: (time: number, duration: number) => void } & ({ lessonId: string; token?: never } | { token: string; lessonId?: never });

export function LessonVideo({ expectedId, caption, lessonId, token, itemId, title, ink, onPlayed }: Props) {
  const itemUrl = token ? `/api/share/${token}/items/${itemId}` : `/api/lessons/${lessonId}/items/${itemId}`;
  const src = token ? itemUrl : `${itemUrl}/file`;
  const metadataUrl = token ? `${itemUrl}/tutor/video` : itemUrl;
  const [playback, setPlayback] = useState<{ id: string; scenes: Scene[] } | "unavailable" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(metadataUrl, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error("Could not load scene details.");
        const data = await r.json();
        if (!controller.signal.aborted) setPlayback(data.scenes?.length ? data : "unavailable");
      })
      .catch(() => { if (!controller.signal.aborted) setPlayback("unavailable"); });
    return () => controller.abort();
  }, [metadataUrl]);

  if (!playback) return <p role="status" className="t-small text-fg2">Loading video…</p>;
  if (expectedId && (playback === "unavailable" || playback.id !== expectedId)) {
    return <p role="status">The original lesson video is unavailable. {caption}</p>;
  }
  if (playback === "unavailable") {
    return (
      <>
        <video src={src} controls playsInline aria-label={title} className="w-full rounded-[10px] bg-black aspect-video"
          onTimeUpdate={(e) => { const el = e.currentTarget; if (!el.paused && !el.seeking) onPlayed?.(el.currentTime, el.duration); }} />
        <p role="status" className="t-small text-fg2 mt-2">Ask tutor is unavailable because the scene details couldn’t be loaded.</p>
      </>
    );
  }
  const query = token ? `?videoId=${encodeURIComponent(playback.id)}` : "";
  const tutorEndpoints = {
    session: `${itemUrl}/tutor/session${query}`,
    ...(token ? { history: `${itemUrl}/tutor/history${query}`, usage: `${itemUrl}/tutor/usage${query}` } : {}),
  };
  return <Player caption={caption} compact ink={ink} onPlayed={onPlayed} downloadable={false} video={{ ...playback, title, url: src }} tutorEndpoints={tutorEndpoints} />;
}
