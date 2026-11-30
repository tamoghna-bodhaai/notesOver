"use client";
import { useEffect, useRef } from "react";
import { Mic, MicOff, PhoneOff, Loader2 } from "lucide-react";
import type { Line, TutorState } from "@/lib/useLiveTutor";

const LABEL: Record<TutorState, string> = { idle: "Ended", connecting: "Connecting…", listening: "Listening — ask anything", speaking: "Tutor is speaking — talk to interrupt", error: "Something went wrong" };

export function TutorPanel({ state, lines, error, muted, level, onMute, onEnd, sceneTitle }: { state: TutorState; lines: Line[]; error: string; muted: boolean; level: number; onMute: () => void; onEnd: () => void; sceneTitle: string }) {
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [lines]);
  const scale = 1 + Math.min(0.5, level * 4);
  return (
    <section aria-label="Voice tutor" className="rounded-[10px] border border-subtle bg-surface p-4 grid gap-3">
      <div className="flex items-center gap-3">
        <span className="relative size-12 shrink-0 grid place-items-center">
          <span className={`absolute inset-0 rounded-full transition-transform duration-100 ${state === "speaking" ? "bg-teal/25 animate-pulse" : "bg-blue/20"}`} style={{ transform: state === "listening" ? `scale(${scale})` : undefined }} />
          <span className={`relative size-10 rounded-full grid place-items-center ${state === "speaking" ? "bg-teal" : "bg-blue"} text-on-accent`}>
            {state === "connecting" ? <Loader2 size={18} className="animate-spin" /> : muted ? <MicOff size={18} /> : <Mic size={18} />}
          </span>
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-medium" aria-live="polite">{muted && state === "listening" ? "Muted" : LABEL[state]}</p>
          <p className="t-caption text-fg3 truncate">Paused at: {sceneTitle}</p>
        </div>
        <button onClick={onMute} disabled={state === "connecting" || state === "error"} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} className="size-11 grid place-items-center rounded-full bg-raised hover:bg-subtle disabled:opacity-50">{muted ? <MicOff size={18} /> : <Mic size={18} />}</button>
        <button onClick={onEnd} aria-label="End and resume video" className="h-11 px-3 inline-flex items-center gap-2 rounded-full bg-red text-on-accent"><PhoneOff size={18} /><span className="hidden sm:inline">End</span></button>
      </div>
      {error && <p role="alert" className="t-small text-red">{error}</p>}
      {lines.length > 0 && (
        <div ref={log} className="max-h-48 overflow-y-auto grid gap-1.5 t-small">
          {lines.map((l, i) => (
            <p key={i} className={l.who === "you" ? "text-fg2" : "text-fg"}><span className="t-caption text-fg3 mr-2 uppercase">{l.who}</span>{l.text}</p>
          ))}
        </div>
      )}
    </section>
  );
}
