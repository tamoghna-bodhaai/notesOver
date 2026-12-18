"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Pause, RotateCcw, Captions, ChevronDown, Maximize, MoreVertical, RefreshCw, Download, MessageCircleQuestion } from "lucide-react";
import { useLiveTutor, type TutorEndpoints } from "@/lib/useLiveTutor";
import { BoardHistory } from "./BoardHistory";
import { TutorBoard } from "./TutorBoard";
import { TutorPanel, TutorHistory, type Moments } from "@/components/TutorPanel";
import type { Video } from "@/lib/types";

/**
 * Video player. With a URL it drives a real <video> (custom controls, chapters, captions and
 * transcript follow its clock); otherwise it plays a time-driven Manim-style preview.
 */
export function Player({ video, caption, onRegenerate, compact = false, autoPlay = false, downloadable = true, tutorEndpoints, ink = false, onPlayed, rail }: {
  video: Pick<Video, "id" | "title" | "scenes" | "url">;
  caption?: React.ReactNode;
  compact?: boolean;
  autoPlay?: boolean;
  downloadable?: boolean;
  tutorEndpoints?: TutorEndpoints;
  /** Called while the video plays, never while it is scrubbed: the current time and the length in seconds. */
  onPlayed?: (time: number, duration: number) => void;
  /** Present mode: controls float as an ink panel inside the frame, matching the Present dock. */
  ink?: boolean;
  onRegenerate?: (idx: number, instructions?: string) => void | Promise<void>;
  /** Chat stage: the live doubt and past doubts render in the conversation beside the video, never under it. */
  rail?: { tutor: HTMLElement | null; history: HTMLElement | null; onTutorChange?: (open: boolean) => void };
}) {
  const total = useMemo(() => video.scenes.reduce((a, s) => a + s.duration, 0), [video.scenes]);
  const starts = useMemo(() => { let t = 0; return video.scenes.map((s) => { const st = t; t += s.duration; return st; }); }, [video.scenes]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [speed, setSpeed] = useState(1);
  const [cc, setCc] = useState(true);
  const [revision, setRevision] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [revisionError, setRevisionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState(true);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const real = Boolean(video.url);
  const endTutorRef = useRef<() => void>(() => {});
  const tutor = useLiveTutor(video.id, () => endTutorRef.current(), tutorEndpoints);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorScene, setTutorScene] = useState(0);
  const [tutorAt, setTutorAt] = useState(0);
  const onTutorChange = useRef(rail?.onTutorChange);
  onTutorChange.current = rail?.onTutorChange;
  const inRail = !!rail?.tutor;

  const hasBoard = tutorOpen && tutor.steps.length > 0;
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hasBoard) stage.current?.scrollIntoView({ block: "nearest" });
  }, [hasBoard]);

  // The panel opens below the video (off screen in full screen), so bring it into view.
  useEffect(() => { if (tutorOpen && !inRail) panel.current?.scrollIntoView({ block: "nearest" }); }, [tutorOpen, inRail]);
  // Tell the stage when a doubt opens or closes, and close it if this player goes away mid-doubt.
  useEffect(() => {
    onTutorChange.current?.(tutorOpen);
    return () => { if (tutorOpen) onTutorChange.current?.(false); };
  }, [tutorOpen]);

  useEffect(() => {
    const el = vid.current;
    if (!el) return;
    el.defaultPlaybackRate = speed;
    el.playbackRate = speed;
  }, [speed, video.url]);

  // Real video: the element is the clock. Play/pause follow `playing`; rAF keeps captions smooth.
  useEffect(() => {
    const el = vid.current;
    if (!real || !el) return;
    if (playing) { if (el.ended) el.currentTime = 0; el.play().catch(() => setPlaying(false)); } else el.pause();
    if (!playing) return;
    let raf = 0;
    const tick = () => { setT(el.currentTime); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, real]);

  useEffect(() => {
    if (real || !playing) return;
    let raf = 0;
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      setT((x) => {
        const n = x + dt * speed;
        if (n >= total) { setPlaying(false); return total; }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, real, speed]);

  // Auto-hide controls after 2.5s without pointer/keyboard activity while playing.
  const poke = () => {
    setActive(true);
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => setActive(false), 2500);
  };
  useEffect(() => { if (playing) poke(); return () => { if (idle.current) clearTimeout(idle.current); }; }, [playing]);
  const showControls = !playing || active || menu;

  const sceneIdx = Math.max(0, starts.findLastIndex((s) => s <= t));
  const scene = video.scenes[sceneIdx];
  const local = scene?.duration ? Math.max(0, Math.min(1, (t - starts[sceneIdx]) / scene.duration)) : 0;
  const seek = (s: number) => { setT(s); if (vid.current) vid.current.currentTime = s; };
  if (!scene) return <p role="status">Scene details are unavailable for this video.</p>;
  const downloadHref = downloadable && video.url ? `${video.url}?download=${encodeURIComponent(video.title.slice(0, 50) || "xplain")}` : null;
  // Seek without leaving the doubt: the video stays paused on the moment the tutor pointed at.
  const moments: Moments = { scenes: video.scenes, starts, onSeek: (s) => { setPlaying(false); seek(s + 0.01); } };
  // Where doubts were asked: past ones, plus the one open now.
  const marks = [...tutor.history.map((c) => ({ t: c.t, label: c.sceneTitle })), ...(tutorOpen ? [{ t: tutorAt, label: "Doubt open now" }] : [])];
  const askTutor = () => { setPlaying(false); setMenu(false); setTutorScene(sceneIdx); setTutorAt(t); setTutorOpen(true); void tutor.start(sceneIdx, t, scene?.title ?? ""); };
  const endTutor = () => { tutor.stop(); setTutorOpen(false); if (t < total) setPlaying(true); };
  endTutorRef.current = endTutor;
  const doubtButton = (className = "inline-flex") => real && (
    <button type="button" onClick={() => (tutorOpen ? endTutor() : askTutor())} title={tutorOpen ? "End the chat and resume the video" : "Pause and ask the tutor, by voice or typing"}
      className={`${className} shrink-0 h-11 px-4 items-center gap-2 rounded-full t-small font-medium whitespace-nowrap transition-colors ${tutorOpen ? "border border-subtle bg-surface text-fg hover:bg-raised" : "bg-blue text-on-accent"}`}>
      {tutorOpen ? <Play size={18} aria-hidden /> : <MessageCircleQuestion size={18} aria-hidden />}{tutorOpen ? (inRail ? "Resume video" : "Back to video") : "Ask a doubt"}
    </button>
  );

  // On short screens the full-page player narrows so the video and the Ask a doubt row fit without scrolling.
  return (
    <div ref={wrap} className={`group/player flex flex-col gap-4 min-w-0 w-full [&:fullscreen]:block [&:fullscreen]:overflow-auto [&:fullscreen]:bg-canvas ${compact ? "" : "md:max-w-[max(32rem,calc((100dvh-12rem)*16/9))] [&:fullscreen]:max-w-none"}`}>
      <div ref={stage} tabIndex={0} role="region" aria-label="Video player" onMouseMove={poke} onTouchStart={poke} onMouseLeave={() => playing && setActive(false)} onFocusCapture={poke} onKeyDown={(event) => {
        poke();
        if (tutorOpen || event.target !== event.currentTarget) return;
        if (event.code === "Space" || event.key === "k") { event.preventDefault(); setPlaying((p) => !p); }
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          seek(Math.max(0, Math.min(total, t + (event.key === "ArrowRight" ? 5 : -5))));
        }
      }} className={`relative aspect-video ${hasBoard ? "min-h-[min(340px,43dvh)]" : ""} bg-black overflow-hidden select-none ${compact ? "rounded-[10px]" : "-mx-4 md:mx-0 rounded-none md:rounded-[10px]"} ${showControls ? "" : "cursor-none"}`}>
        <div className="absolute inset-0" inert={tutorOpen}>
          {video.url ? (
            <>
              <video ref={vid} src={video.url} preload="metadata" playsInline className="w-full h-full" onEnded={() => { setPlaying(false); setT(total); }} onPause={() => setPlaying(false)} onPlay={e => tutorOpen ? e.currentTarget.pause() : setPlaying(true)}
                onTimeUpdate={(e) => { const el = e.currentTarget; if (!el.paused && !el.seeking) onPlayed?.(el.currentTime, el.duration); }} />
              {!tutorOpen && !playing && t === 0 && (
                <video src={`${video.url}#t=2`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden className="absolute inset-0 size-full object-contain pointer-events-none" />
              )}
              <button className="absolute inset-0 w-full h-full" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"} />
            </>
          ) : (
            <button className="absolute inset-0 w-full h-full" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>
              <SceneArt idx={sceneIdx} p={local} />
            </button>
          )}

          {cc && t > 0 && (
            <div className={`absolute inset-x-0 flex justify-center px-6 pointer-events-none transition-[bottom] duration-300 ${showControls ? "bottom-20" : "bottom-4"}`}>
              <p className="bg-black/75 text-white text-[15px] md:text-[18px] leading-snug px-3 py-1.5 rounded-md max-w-[80%] text-center">{captionAt(scene.narration, local)}</p>
            </div>
          )}

          {!tutorOpen && !playing && t === 0 && (
            <div className="absolute inset-0 grid place-items-center pointer-events-none">
              <span className="size-16 rounded-full bg-blue text-on-accent grid place-items-center"><Play size={28} fill="currentColor" /></span>
            </div>
          )}

          {!tutorOpen && <>
          {/* Controls */}
          <div aria-hidden={!showControls} className={`absolute transition-all duration-300 ${ink ? "inset-x-3 bottom-3 rounded-[22px] bg-[#1c211d]/90 backdrop-blur px-3 md:px-4 pt-2.5 pb-1 [--accent-blue:#c8eb8a] [--text-primary:#f8faf5] [--text-secondary:#c9d3c1] [--bg-canvas:#1c211d]" : "inset-x-0 bottom-0 bg-surface/80 backdrop-blur px-2 md:px-3 pt-2 pb-1"} ${showControls ? "opacity-100 translate-y-0" : `opacity-0 ${ink ? "translate-y-4" : "translate-y-full"} pointer-events-none`}`}>
            <ChapterSeekBar scenes={video.scenes} starts={starts} total={total} t={t} onSeek={seek} marks={marks} />
            <div className="@container flex items-center gap-1 text-fg">
              <button className="size-11 grid place-items-center" onClick={() => (t >= total ? (setT(0), setPlaying(true)) : setPlaying((p) => !p))} aria-label={playing ? "Pause" : "Play"}>
                {t >= total ? <RotateCcw size={20} /> : playing ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <span className="t-caption font-mono text-fg2 tabular-nums whitespace-nowrap">{fmt(t)}<span className="hidden @[320px]:inline"> / {fmt(total)}</span></span>
              <span className="hidden @[400px]:block t-caption text-fg2 truncate min-w-0 ml-2">{scene.title}</span>
              <span className="flex-1" />
              <select aria-label="Playback speed" title="Playback speed" value={speed}
                onFocus={() => setMenu(false)}
                onChange={(e) => { setSpeed(Number(e.currentTarget.value)); poke(); }}
                className="h-11 w-14 shrink-0 cursor-pointer appearance-none rounded-md bg-transparent text-center text-sm font-medium tabular-nums text-fg2 hover:text-fg">
                {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => (
                  <option key={rate} value={rate} className="bg-canvas text-fg">{rate}×</option>
                ))}
              </select>
              {downloadHref && <a href={downloadHref} download className="size-11 hidden @[400px]:grid place-items-center text-fg2 hover:text-fg" aria-label="Download video" title="Download video"><Download size={20} /></a>}
              <button className={`size-11 grid place-items-center ${cc ? "text-blue" : "text-fg2"}`} onClick={() => setCc((c) => !c)} aria-pressed={cc} aria-label="Captions"><Captions size={20} aria-hidden /></button>
              <button className="size-11 grid place-items-center text-fg2" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())} aria-label="Full screen"><Maximize size={20} aria-hidden /></button>
              {(onRegenerate || downloadHref) && <div className="relative" onKeyDown={(e) => { if (e.key === "Escape" && menu) { e.preventDefault(); setMenu(false); (e.currentTarget.querySelector("button") as HTMLButtonElement | null)?.focus(); } }}>
                <button className="size-11 grid place-items-center text-fg2" onClick={() => setMenu((m) => !m)} aria-label="More options" aria-haspopup="true" aria-expanded={menu}><MoreVertical size={20} aria-hidden /></button>
                {menu && (
                  <div className="absolute right-0 bottom-12 w-56 bg-raised border border-subtle rounded-[8px] py-1 z-10">
                    {onRegenerate && <button className="w-full text-left px-3 h-11 t-small hover:bg-subtle flex items-center gap-2" onClick={() => { setMenu(false); setPlaying(false); setRevision(sceneIdx); setFeedback(""); setRevisionError(""); }}>
                      <RefreshCw size={16} />Regenerate this scene
                    </button>}
                    {downloadHref ? (
                      <a href={downloadHref} download onClick={() => setMenu(false)} className="w-full text-left px-3 h-11 t-small hover:bg-subtle flex items-center gap-2"><Download size={16} />Download video (MP4)</a>
                    ) : (
                      <span className="w-full px-3 h-11 t-small text-fg3 flex items-center gap-2" title="Previews can't be downloaded"><Download size={16} />Download unavailable for previews</span>
                    )}
                  </div>
                )}
              </div>}
            </div>
          </div>
          </>}
        </div>
        {hasBoard ? <TutorBoard steps={tutor.steps} onEnd={endTutor} onAsk={tutor.wrapping || tutor.state === "error" ? undefined : tutor.sendText} />
          : doubtButton("hidden group-[:fullscreen]/player:inline-flex absolute top-4 right-4")}
      </div>

      {/* Ask a doubt sits outside the auto-hiding controls, so it is always in reach. */}
      {(caption || real) && (
        <div className={`flex items-center justify-end gap-3 ${caption ? "max-sm:flex-col max-sm:items-start" : ""}`}>
          {caption && <div className="min-w-0 flex-1">{caption}</div>}
          {doubtButton()}
        </div>
      )}

      {(() => {
        const live = tutorOpen && <TutorPanel state={tutor.state} lines={tutor.lines} error={tutor.error} muted={tutor.muted} level={tutor.level} onMute={() => tutor.setMuted((m) => !m)} onEnd={endTutor} sceneTitle={video.scenes[tutorScene]?.title ?? ""} pausedAt={fmt(tutorAt)} fill={inRail} moments={moments} deadline={tutor.deadline} wrapping={tutor.wrapping} onSend={tutor.sendText} micOff={tutor.micOff} onDraft={tutor.setDrafting} />;
        const past = <>
          <TutorHistory chats={tutor.history} onSeek={(s) => { if (tutorOpen) endTutor(); seek(s); setPlaying(false); }} onClear={tutor.clearHistory} moments={{ ...moments, onSeek: (s) => { if (tutorOpen) endTutor(); moments.onSeek(s); } }} />
          {tutor.historyError && <p role="status" className="t-small text-fg2">{tutor.historyError}</p>}
        </>;
        return <>
          {rail?.tutor ? (live && createPortal(live, rail.tutor)) : live && <div ref={panel} className="scroll-my-4">{live}</div>}
          {rail?.history ? createPortal(past, rail.history) : rail ? null : past}
        </>;
      })()}

      {revision !== null && onRegenerate && <form className="rounded-[8px] border border-subtle p-3 grid gap-2" onSubmit={async (e) => {
        e.preventDefault();
        if (submitting) return;
        setSubmitting(true);
        try { await onRegenerate(revision, feedback.trim() || undefined); setRevision(null); }
        catch (err) { setRevisionError(err instanceof Error ? err.message : "Regeneration failed. Try again."); }
        finally { setSubmitting(false); }
      }}>
        <label className="grid gap-1">Changes for scene {revision + 1} (optional)
          <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={1000} rows={2} className="rounded bg-surface border border-subtle p-2" />
        </label>
        <div className="flex gap-3"><button disabled={submitting} className="text-blue">Regenerate scene</button><button disabled={submitting} type="button" onClick={() => setRevision(null)}>Cancel</button></div>
        {revisionError && <p role="alert">{revisionError}</p>}
      </form>}
      {!!scene.qualityWarnings?.length && <p className="t-small text-fg2" role="status">{scene.qualityWarnings.join(" ")}</p>}

      {/* Transcript synced to playback */}
      <div className="grid items-start gap-2 sm:grid-flow-col sm:auto-cols-fr">
      {(!compact || video.scenes.some(s=>s.narration)) && <details className="player-transcript group/transcript rounded-[10px] border border-subtle">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[9px] px-3 py-2 hover:bg-surface [&::-webkit-details-marker]:hidden">
          <span className="t-h2">Transcript</span>
          <ChevronDown size={18} aria-hidden className="shrink-0 text-fg2 group-open/transcript:rotate-180" />
        </summary>
        <div className="flex flex-col gap-1 p-2 pt-0">
          {video.scenes.map((s, i) => (
            <button key={i} type="button" onClick={() => seek(starts[i] + 0.01)} className={`text-left rounded-[8px] px-3 py-2 transition-colors ${i === sceneIdx ? "bg-raised" : "hover:bg-surface"}`}>
              <span className="t-caption font-mono text-fg3 mr-3">{fmt(starts[i])}</span>
              <span className={i === sceneIdx ? "text-fg" : "text-fg2"}>{s.narration}</span>
            </button>
          ))}
        </div>
      </details>}
      {!tutorOpen && <BoardHistory historyUrl={tutor.historyUrl} key={video.id} chats={tutor.history} pause={()=>setPlaying(false)} />}
      </div>
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Progress bar split into one segment per chapter; hovering or dragging names the chapter under the pointer. */
function ChapterSeekBar({ scenes, starts, total, t, onSeek, marks = [] }: { scenes: Video["scenes"]; starts: number[]; total: number; t: number; onSeek: (s: number) => void; marks?: { t: number; label: string }[] }) {
  const [hover, setHover] = useState<number | null>(null); // 0..1 along the bar
  const span = total || 1;
  const at = (time: number) => Math.max(0, starts.findLastIndex((s) => s <= time));
  const pct = Math.min(100, (t / span) * 100);
  const hovered = hover === null ? -1 : at(hover * span);
  return (
    <div className="relative h-5 mx-2"
      onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width))); }}
      onPointerLeave={() => setHover(null)} onPointerCancel={() => setHover(null)}>
      {/* Visually hidden range keeps keyboard, touch and screen-reader seeking. It overhangs by half its 16px thumb so clicks match the bar. */}
      <input type="range" min={0} max={total} step={0.1} value={t} onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Seek" aria-valuetext={`${fmt(t)} of ${fmt(total)}, ${scenes[at(t)]?.title ?? ""}`}
        className="peer absolute -left-2 top-0 z-10 m-0 h-full w-[calc(100%+16px)] appearance-none opacity-0 cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:size-4 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:border-0" />
      {scenes.map((s, i) => (
        <span key={i} aria-hidden className={`absolute top-1/2 -translate-y-1/2 rounded-full overflow-hidden bg-fg/25 pointer-events-none transition-[height] duration-[120ms] ${i === hovered ? "h-2" : "h-1"}`}
          style={{ left: `${(starts[i] / span) * 100}%`, width: `calc(${(s.duration / span) * 100}% - ${i < scenes.length - 1 ? 3 : 0}px)` }}>
          <span className="block h-full bg-blue" style={{ width: `${s.duration ? Math.max(0, Math.min(1, (t - starts[i]) / s.duration)) * 100 : 0}%` }} />
        </span>
      ))}
      {/* Lime dots where a doubt was asked; the hover label names it. Seeking stays on the bar itself. */}
      {marks.map((m, i) => (
        <span key={`${m.t}-${i}`} aria-hidden className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--marker)] ring-2 ring-surface pointer-events-none"
          style={{ left: `${Math.min(100, (m.t / span) * 100)}%` }} />
      ))}
      <span aria-hidden className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue pointer-events-none peer-focus-visible:ring-4 peer-focus-visible:ring-blue/35" style={{ left: `${pct}%` }} />
      {hover !== null && scenes[hovered] && (
        <span aria-hidden className="absolute bottom-full z-20 mb-2 max-w-[min(18rem,80%)] rounded-[8px] bg-[#1c211d] px-3 py-1.5 text-center text-[#f8faf5] pointer-events-none" style={{ left: `${hover * 100}%`, transform: `translateX(-${hover * 100}%)` }}>
          <span className="block t-small font-medium truncate">{scenes[hovered].title}</span>
          <span className="block t-caption font-mono tabular-nums">{fmt(hover * span)}{!!scenes[hovered].qualityWarnings?.length && " · Needs review"}{marks.some((m) => Math.abs(m.t / span - hover) < 0.015) && " · Doubt asked here"}</span>
        </span>
      )}
    </div>
  );
}

/** Display short, readable transcript cues using the measured scene duration. */
function captionAt(narration: string, progress: number) {
  const words = narration.trim().split(/\s+/);
  const width = 8;
  const start = Math.floor(Math.min(words.length - 1, Math.floor(words.length * progress)) / width) * width;
  return words.slice(start, start + width).join(" ");
}

/** Procedural 3b1b-style visual per scene, driven by progress p ∈ [0,1]. */
function SceneArt({ idx, p }: { idx: number; p: number }) {
  const W = 320, H = 180;
  const k = idx % 4;
  const curve = (f: (x: number) => number, upto: number) => {
    let d = "";
    for (let i = 0; i <= 100 * upto; i++) { const x = i / 100; d += `${i ? "L" : "M"}${40 + x * 250} ${140 - f(x) * 100}`; }
    return d;
  };
  const fx = (x: number) => [0.5 + 0.35 * Math.sin(x * Math.PI * 2), x * x, Math.sin(x * Math.PI) * 0.9, 0.2 + 0.6 * x][k];
  const draw = Math.min(1, p * 1.6);
  const px = Math.min(1, Math.max(0, (p - 0.4) / 0.6));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full bg-canvas" aria-hidden>
      {Array.from({ length: 9 }, (_, i) => <line key={"v" + i} x1={40 + i * 31.25} y1={20} x2={40 + i * 31.25} y2={150} stroke="var(--accent-blue)" strokeOpacity="0.08" />)}
      <line x1="40" y1="140" x2="295" y2="140" stroke="var(--text-primary)" strokeOpacity="0.6" />
      <line x1="40" y1="20" x2="40" y2="150" stroke="var(--text-primary)" strokeOpacity="0.6" />
      {k === 2 && <path d={`${curve(fx, draw)} L ${40 + draw * 250} 140 L 40 140 Z`} fill="var(--accent-teal)" fillOpacity={0.25 * px} />}
      <path d={curve(fx, draw)} fill="none" stroke={k === 3 ? "var(--accent-green)" : "var(--accent-blue)"} strokeWidth="2.5" strokeLinecap="round" />
      {px > 0 && <circle cx={40 + px * 250} cy={140 - fx(px) * 100} r="4.5" fill="var(--accent-yellow)" />}
      {k === 1 && px > 0 && (() => {
        const x = px, y = fx(x), m = 2 * x;
        return <line x1={40 + (x - 0.2) * 250} y1={140 - (y - 0.2 * m) * 100} x2={40 + (x + 0.2) * 250} y2={140 - (y + 0.2 * m) * 100} stroke="var(--accent-yellow)" strokeWidth="1.5" />;
      })()}
    </svg>
  );
}
