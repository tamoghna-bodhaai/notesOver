"use client";
import { Check, Loader2, Wrench, Circle, Pause } from "lucide-react";
import { STAGES } from "@/lib/store";
import type { Video } from "@/lib/types";

export function Stepper({ video }: { video: Video }) {
  const activeIdx = STAGES.findIndex((s) => s.key === video.stage);
  const retrying = video.scenes.some((s) => s.status === "retrying");
  return (
    <ol className="flex flex-col" aria-label="Generation progress">
      {STAGES.map((s, i) => {
        const state = video.status === "done" || i < activeIdx ? "done" : i === activeIdx ? (video.status === "paused" ? "paused" : retrying && s.key === "animating" ? "retry" : "active") : "todo";
        const label = s.key === "animating" && state !== "todo" ? `${s.label} (scene ${Math.min(video.scenes.filter((x) => x.status === "done").length + (state === "done" ? 0 : 1), video.scenes.length)}/${video.scenes.length})` : s.label;
        return (
          <li key={s.key} className="flex gap-4" aria-current={state === "active" || state === "retry" || state === "paused" ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span
                className={`grid place-items-center size-8 rounded-full border transition-colors duration-[200ms] ${
                  state === "done" ? "bg-teal/15 border-teal text-teal" : state === "active" ? "border-blue text-blue glow-blue" : state === "paused" ? "border-fg3 text-fg2" : state === "retry" ? "border-yellow text-yellow glow-yellow" : "border-subtle text-fg3"
                }`}
              >
                {state === "done" ? <Check size={16} strokeWidth={2.5} /> : state === "active" ? <Loader2 size={16} className="animate-spin" /> : state === "retry" ? <Wrench size={15} /> : state === "paused" ? <Pause size={14} fill="currentColor" /> : <Circle size={8} fill="currentColor" />}
              </span>
              {i < STAGES.length - 1 && <span className={`w-px flex-1 min-h-6 ${i < activeIdx || video.status === "done" ? "bg-teal/60" : "bg-subtle"}`} />}
            </div>
            <div className="pb-6 pt-1 min-w-0">
              <p className={`font-medium ${state === "todo" ? "text-fg3" : "text-fg"}`}>
                {label}
                <span className="sr-only"> — {state === "done" ? "complete" : state === "todo" ? "waiting" : state === "retry" ? "retrying" : state === "paused" ? "paused" : "in progress"}</span>
              </p>
              {(state === "active" || state === "retry" || state === "paused") && video.subStatus && (
                <p key={video.subStatus} className={`t-small mt-0.5 fade-up ${state === "retry" ? "text-yellow" : "text-fg2"}`}>{video.subStatus}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
