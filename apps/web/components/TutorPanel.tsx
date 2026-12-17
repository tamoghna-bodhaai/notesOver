"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Loader2, GraduationCap, Play } from "lucide-react";
import type { Line, TutorChat, TutorState } from "@/lib/useLiveTutor";
import { TutorBoard } from "./TutorBoard";
import { readStep, type BoardStep } from "@/lib/tutorBoard";
import { MathText } from "@/components/ui";

const LABEL: Record<TutorState, string> = { idle: "Ended", connecting: "Connecting…", listening: "Listening — ask anything", speaking: "Tutor is speaking — talk to interrupt", error: "Something went wrong" };

/** The live doubt. `fill`: it takes the whole conversation rail beside the video, log scrolling and input pinned. */
export function TutorPanel({ state, lines, error, muted, level, onMute, onEnd, sceneTitle, pausedAt, fill = false, deadline, wrapping, onSend }: { state: TutorState; lines: Line[]; error: string; muted: boolean; level: number; onMute: () => void; onEnd: () => void; sceneTitle: string; pausedAt?: string; fill?: boolean; deadline?: number | null; wrapping?: boolean; onSend?: (text: string) => boolean }) {
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  // Coarse clock for the "time left" hint; no ticking countdown.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, [deadline]);
  const left = deadline ? deadline - now : Infinity;
  const timeHint = wrapping ? "Wrapping up, back to the video soon" : left < 60_000 ? "About 1 min left for questions" : "";
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [lines]);
  const scale = 1 + Math.min(0.5, level * 4);
  return (
    <section aria-label="Voice tutor" className={fill ? "h-full min-h-0 flex flex-col gap-3 p-4" : "rounded-[10px] border border-subtle bg-surface p-4 grid gap-3"}>
      <div className="flex items-center gap-3">
        <span className="relative size-12 shrink-0 grid place-items-center">
          <span className={`absolute inset-0 rounded-full transition-transform duration-100 ${state === "speaking" ? "bg-teal/25 animate-pulse" : "bg-blue/20"}`} style={{ transform: state === "listening" ? `scale(${scale})` : undefined }} />
          <span className={`relative size-10 rounded-full grid place-items-center ${state === "speaking" ? "bg-teal" : "bg-blue"} text-on-accent`}>
            {state === "connecting" ? <Loader2 size={18} className="animate-spin" /> : muted ? <MicOff size={18} /> : <Mic size={18} />}
          </span>
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-medium" aria-live="polite">{muted && state === "listening" ? "Muted" : LABEL[state]}</p>
          <p className="t-caption text-fg3 truncate">{pausedAt ? <><span className="font-mono rounded-full bg-[var(--marker)] text-fg px-1.5 mr-1">{pausedAt}</span>{sceneTitle}</> : <>Paused at: {sceneTitle}</>}{timeHint && <span className="text-yellow"> · {timeHint}</span>}</p>
        </div>
        <button onClick={onMute} disabled={state === "connecting" || state === "error"} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} className="size-11 grid place-items-center rounded-full bg-raised hover:bg-subtle disabled:opacity-50">{muted ? <MicOff size={18} /> : <Mic size={18} />}</button>
        {fill
          ? <button onClick={onEnd} className="h-11 px-4 inline-flex items-center gap-2 rounded-full bg-blue text-on-accent t-small font-medium whitespace-nowrap"><Play size={16} aria-hidden />Resume video</button>
          : <button onClick={onEnd} aria-label="End and resume video" className="h-11 px-3 inline-flex items-center gap-2 rounded-full bg-red text-on-accent"><PhoneOff size={18} /><span className="hidden sm:inline">End</span></button>}
      </div>
      {error && <p role="alert" className="t-small text-red">{error}</p>}
      {fill ? (
        <div ref={log} className="flex-1 min-h-0 overflow-y-auto">
          {lines.length > 0 ? <Bubbles lines={lines} /> : <p className="t-small text-fg2 py-2">Ask about what&apos;s on screen, by voice or typing. The video stays paused here.</p>}
        </div>
      ) : lines.length > 0 && (
        <div ref={log} className="max-h-72 overflow-y-auto">
          <Bubbles lines={lines} />
        </div>
      )}
      {onSend && (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (onSend(draft)) setDraft(""); }}>
          <label htmlFor="tutor-typed" className="sr-only">Type your doubt</label>
          <input id="tutor-typed" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} autoComplete="off"
            disabled={state === "connecting" || state === "error" || wrapping} placeholder="Or type your doubt…"
            className="h-11 min-w-0 flex-1 rounded-full border border-subtle bg-canvas px-4 t-small text-fg placeholder:text-fg3 disabled:opacity-50" />
          <button type="submit" disabled={!draft.trim() || state === "connecting" || state === "error" || wrapping}
            className="h-11 px-4 rounded-full bg-blue text-on-accent t-small font-medium disabled:opacity-50">Send</button>
        </form>
      )}
    </section>
  );
}

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Past tutor conversations for this video, newest first. Includes snapshots of the board. */
export function TutorHistory({ chats, onSeek, onClear }: { chats: TutorChat[]; onSeek: (t: number) => void; onClear: () => void }) {
  if (!chats.length) return null;
  return (
    <details className="rounded-[10px] border border-subtle bg-surface p-4">
      <summary className="cursor-pointer font-medium">Tutor conversations <span className="t-caption text-fg3">({chats.length})</span></summary>
      <div className="mt-3 grid gap-4 max-h-96 overflow-y-auto">
        {[...chats].reverse().map((c) => (
          <div key={c.at} className="grid gap-2 border-t border-subtle pt-3 first:border-0 first:pt-0">
            <div className="flex items-center gap-2 t-caption text-fg3">
              <button onClick={() => onSeek(c.t)} className="font-mono text-blue hover:underline" title="Jump to this moment">{fmt(c.t)}</button>
              <span className="truncate">{c.sceneTitle}</span>
              <span className="ml-auto shrink-0">{new Date(c.at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</span>
            </div>
            <Bubbles lines={c.lines} fallbackAt={c.at} />
          </div>
        ))}
        <button onClick={onClear} className="justify-self-start t-caption text-fg3 hover:text-red">Clear history</button>
      </div>
    </details>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Chat-style message bubbles: learner on the right, tutor on the left, time under each. */
function Bubbles({ lines, fallbackAt }: { lines: Line[]; fallbackAt?: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [atStep, setAtStep] = useState<number>();
  const steps: BoardStep[] = [];
  const cards = lines.map(l => {
    if (!l.board) return;
    const drawing = fallbackAt ? readStep(l.board) : l.board;
    if (!drawing) return;
    steps.push(drawing);
    return { drawing, number: steps.length };
  });
  return (
    <>
    <ul className="grid gap-2 py-1">
      {lines.map((l, i) => {
        const you = l.who === "you", at = l.at ?? fallbackAt;
        const card = cards[i];
        const grouped = lines[i - 1]?.who === l.who;
        return (
          <li key={i} className={`flex gap-2 max-w-[85%] ${you ? "justify-self-end" : "justify-self-start"} ${grouped ? "-mt-1" : ""}`}>
            {!you && (grouped ? <span className="w-8 shrink-0" /> : <TutorAvatar />)}
            <div className={`flex flex-col min-w-0 ${you ? "items-end" : "items-start"}`}>
            {!grouped && <span className="t-caption text-fg3 px-1 mb-0.5">{you ? "You" : "Tutor"}</span>}
            {card ? (
              <div className="rounded-xl bg-raised px-3 py-2 max-w-full t-small">
                <span className="block t-caption text-fg2">Board · {card.number}</span>
                {card.drawing.kind === "show_math" && <div className="overflow-x-auto"><MathText text={`$$${card.drawing.latex}$$`} /></div>}
                <p>{card.drawing.caption ?? (card.drawing.kind === "show_example" ? card.drawing.setup : card.drawing.kind === "show_note" ? card.drawing.note : card.drawing.kind === "show_graph" ? card.drawing.yLabel + " vs " + card.drawing.xLabel : card.drawing.kind === "show_flow" ? "Flowchart" : "")}</p>
                {fallbackAt && <button className="text-blue underline py-1" onClick={() => { setAtStep(card.number); dialog.current?.showModal(); }}>Review board</button>}
              </div>
            ) : l.math ? (
              <figure className="rounded-2xl rounded-bl-md border border-subtle bg-surface shadow-sm overflow-hidden max-w-full">
                {l.math.caption && <figcaption className="t-caption text-fg3 px-3.5 pt-2">{l.math.caption}</figcaption>}
                <div className="px-3.5 py-2 overflow-x-auto text-fg tutor-math-card"><MathText text={`$$${l.math.latex}$$`} /></div>
              </figure>
            ) : (
              <div className={`px-3.5 py-2 t-small leading-relaxed break-words ${you ? "bg-blue text-on-accent rounded-2xl rounded-br-md" : "bg-raised text-fg rounded-2xl rounded-bl-md"}`}>
                <MathText text={l.text} />
              </div>
            )}
            {at && <time className="t-caption text-fg3 px-1 mt-0.5" dateTime={new Date(at).toISOString()}>{clock(at)}</time>}
          </div>
          </li>
        );
      })}
    </ul>
    {fallbackAt && steps.length > 0 && <dialog ref={dialog} aria-label="Review blackboard" onClose={() => setAtStep(undefined)}
      className="fixed m-auto w-[min(95vw,1040px)] h-[min(88dvh,680px)] rounded-xl backdrop:bg-black/65">
      {atStep && <TutorBoard steps={steps} startAt={atStep} onClose={() => dialog.current?.close()} />}
    </dialog>}
    </>
  );
}

/** Profile-picture style avatar for the tutor, like a chat app DP. */
export function TutorAvatar({ size = 32 }: { size?: number }) {
  return (
    <span aria-hidden className="shrink-0 rounded-full grid place-items-center text-white shadow-sm ring-2 ring-[var(--bg-surface,white)]" style={{ width: size, height: size, background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #14b8a6 100%)" }}>
      <GraduationCap size={Math.round(size * 0.55)} strokeWidth={2} />
    </span>
  );
}
