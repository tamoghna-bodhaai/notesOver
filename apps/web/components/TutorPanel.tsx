"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Loader2, GraduationCap, Play } from "lucide-react";
import type { Line, TutorChat, TutorState } from "@/lib/useLiveTutor";

/** The video's scenes, so a reply that names one can jump the video there. */
export type Moments = { scenes: { title: string }[]; starts: number[]; onSeek: (t: number) => void };
import { TutorBoard } from "./TutorBoard";
import { readStep, type BoardStep } from "@/lib/tutorBoard";
import { MathText } from "@/components/ui";

const LABEL: Record<TutorState, string> = { idle: "Ended", connecting: "Connecting…", listening: "Listening — ask anything", speaking: "Tutor is speaking — talk to interrupt", error: "Something went wrong" };

/** The live doubt. `fill`: it takes the whole conversation rail beside the video, log scrolling and input pinned. */
export function TutorPanel({ state, lines, error, muted, level, onMute, onEnd, sceneTitle, pausedAt, fill = false, moments, deadline, wrapping, onSend, micOff = false, onDraft }: { state: TutorState; lines: Line[]; error: string; muted: boolean; level: number; onMute: () => void; onEnd: () => void; sceneTitle: string; pausedAt?: string; fill?: boolean; moments?: Moments; deadline?: number | null; wrapping?: boolean; onSend?: (text: string) => boolean; micOff?: boolean; onDraft?: (drafting: boolean) => void }) {
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  // Coarse clock for the "time left" hint; no ticking countdown.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, [deadline]);
  const drafting = !!draft.trim();
  useEffect(() => { onDraft?.(drafting); }, [drafting, onDraft]);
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
            {state === "connecting" ? <Loader2 size={18} className="animate-spin" /> : muted || micOff ? <MicOff size={18} /> : <Mic size={18} />}
          </span>
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-medium" aria-live="polite">{micOff && state === "listening" ? "Type your doubt" : micOff && state === "speaking" ? "Tutor is speaking" : muted && state === "listening" ? "Muted" : LABEL[state]}</p>
          <p className="t-caption text-fg3 truncate">{pausedAt ? <><span className="font-mono rounded-full bg-[var(--marker)] text-fg px-1.5 mr-1">{pausedAt}</span>{sceneTitle}</> : <>Paused at: {sceneTitle}</>}{timeHint && <span className="text-yellow"> · {timeHint}</span>}</p>
        </div>
        <button onClick={onMute} disabled={micOff || state === "connecting" || state === "error"} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} className="size-11 grid place-items-center rounded-full bg-raised hover:bg-subtle disabled:opacity-50">{muted ? <MicOff size={18} /> : <Mic size={18} />}</button>
        {fill
          ? <button onClick={onEnd} className="h-11 px-4 inline-flex items-center gap-2 rounded-full bg-blue text-on-accent t-small font-medium whitespace-nowrap"><Play size={16} aria-hidden />Resume video</button>
          : <button onClick={onEnd} aria-label="End and resume video" className="h-11 px-3 inline-flex items-center gap-2 rounded-full bg-red text-on-accent"><PhoneOff size={18} /><span className="hidden sm:inline">End</span></button>}
      </div>
      {micOff && !error && <p role="status" className="t-small text-fg2">We can&apos;t use your microphone, so type your doubt below. The tutor still answers aloud. To talk instead, allow the microphone in your browser and ask again.</p>}
      {error && <p role="alert" className="t-small text-red">{error}</p>}
      {fill ? (
        <div ref={log} className="flex-1 min-h-0 overflow-y-auto">
          {lines.length > 0 ? <Bubbles lines={lines} moments={moments} /> : <p className="t-small text-fg2 py-2">Ask about what&apos;s on screen, by voice or typing. The video stays paused here.</p>}
        </div>
      ) : lines.length > 0 && (
        <div ref={log} className="max-h-72 overflow-y-auto">
          <Bubbles lines={lines} moments={moments} />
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
export function TutorHistory({ chats, onSeek, onClear, moments }: { chats: TutorChat[]; onSeek: (t: number) => void; onClear: () => void; moments?: Moments }) {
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
            <Bubbles lines={c.lines} fallbackAt={c.at} moments={moments} />
          </div>
        ))}
        <button onClick={onClear} className="justify-self-start t-caption text-fg3 hover:text-red">Clear history</button>
      </div>
    </details>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Chat-style message bubbles: learner on the right, tutor on the left, time under each. */
/**
 * Scenes a tutor reply points at: a scene title it names, "scene 3", or a time like 1:42.
 * Shown as chips under the reply that seek the video, so "look at Linked Values" is one tap away.
 */
export function momentsIn(text: string, m: Moments): { t: number; label: string }[] {
  // One chip per scene: a named scene links to its start, an exact time inside it wins.
  const found = new Map<number, number>();
  const lower = text.toLowerCase();
  m.scenes.forEach((s, i) => {
    const title = s.title.trim().toLowerCase();
    if (title.length >= 4 && lower.includes(title)) found.set(i, m.starts[i]);
  });
  for (const x of text.matchAll(/\bscene\s+(\d{1,2})\b/gi)) {
    const i = Number(x[1]) - 1;
    if (m.scenes[i] && !found.has(i)) found.set(i, m.starts[i]);
  }
  const end = m.starts.at(-1) ?? 0;
  for (const x of text.matchAll(/\b(\d{1,2}):([0-5]\d)\b/g)) {
    const t = Number(x[1]) * 60 + Number(x[2]);
    if (t > end + 600) continue;
    found.set(Math.max(0, m.starts.findLastIndex((s) => s <= t)), t);
  }
  return [...found].sort((a, b) => a[1] - b[1]).slice(0, 3).map(([i, t]) => ({ t, label: m.scenes[i]?.title ?? "" }));
}

function Bubbles({ lines, fallbackAt, moments }: { lines: Line[]; fallbackAt?: number; moments?: Moments }) {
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
            {moments && !you && !l.math && (() => {
              const hits = momentsIn(l.text, moments);
              return hits.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {hits.map((h) => (
                    <button key={h.t} type="button" onClick={() => moments.onSeek(h.t)} title="Show this moment in the video"
                      className="inline-flex items-center gap-1.5 min-h-8 px-2.5 rounded-full bg-chip text-on-chip t-caption font-medium hover:brightness-95">
                      <Play size={12} aria-hidden /><span className="font-mono">{fmt(h.t)}</span>{h.label && <span className="truncate max-w-[12rem]">{h.label}</span>}
                    </button>
                  ))}
                </div>
              );
            })()}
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
    <span aria-hidden className="shrink-0 rounded-full grid place-items-center bg-blue text-on-accent shadow-sm ring-2 ring-surface" style={{ width: size, height: size }}>
      <GraduationCap size={Math.round(size * 0.55)} strokeWidth={2} />
    </span>
  );
}
