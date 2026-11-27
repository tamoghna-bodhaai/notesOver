"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Captions, Maximize, MoreVertical, RefreshCw } from "lucide-react";
import type { Video } from "@/lib/types";

/**
 * Video player. Uses <video> when the backend supplies a URL; otherwise plays a
 * time-driven Manim-style preview so chapters, captions and transcript sync work end to end.
 */
export function Player({ video, onRegenerate }: { video: Video; onRegenerate: (idx: number) => void }) {
  const total = useMemo(() => video.scenes.reduce((a, s) => a + s.duration, 0), [video.scenes]);
  const starts = useMemo(() => { let t = 0; return video.scenes.map((s) => { const st = t; t += s.duration; return st; }); }, [video.scenes]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [cc, setCc] = useState(true);
  const [menu, setMenu] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const last = useRef(0);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      setT((x) => {
        const n = x + dt;
        if (n >= total) { setPlaying(false); return total; }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  const sceneIdx = Math.max(0, starts.findLastIndex((s) => s <= t));
  const scene = video.scenes[sceneIdx];
  const local = (t - starts[sceneIdx]) / scene.duration;
  const words = scene.narration.split(" ");
  const shown = words.slice(0, Math.ceil(words.length * Math.min(1, local * 1.15))).join(" ");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;
      if (e.code === "Space" || e.key === "k") { e.preventDefault(); setPlaying((p) => !p); }
      if (e.key === "ArrowRight") setT((x) => Math.min(total, x + 5));
      if (e.key === "ArrowLeft") setT((x) => Math.max(0, x - 5));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const seek = (s: number) => { setT(s); };

  return (
    <div className="flex flex-col gap-4">
      <div ref={wrap} className="relative aspect-video bg-black rounded-[14px] md:rounded-[14px] overflow-hidden -mx-4 md:mx-0 rounded-none select-none">
        {video.url ? (
          <video src={video.url} controls className="w-full h-full" />
        ) : (
          <button className="absolute inset-0 w-full h-full" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>
            <SceneArt idx={sceneIdx} p={local} />
          </button>
        )}

        {cc && t > 0 && (
          <div className="absolute inset-x-0 bottom-16 flex justify-center px-6 pointer-events-none">
            <p className="bg-black/75 text-white text-[15px] md:text-[18px] leading-snug px-3 py-1.5 rounded-md max-w-[80%] text-center">{shown}</p>
          </div>
        )}

        {!playing && t === 0 && (
          <div className="absolute inset-0 grid place-items-center pointer-events-none">
            <span className="size-16 rounded-full bg-blue text-on-accent grid place-items-center"><Play size={28} fill="currentColor" /></span>
          </div>
        )}

        {/* Controls */}
        <div className="absolute inset-x-0 bottom-0 bg-surface/80 backdrop-blur px-2 md:px-3 pt-2 pb-1">
          <div className="relative h-4 flex items-center group">
            <input
              type="range" min={0} max={total} step={0.1} value={t}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Seek"
              className="w-full accent-[var(--accent-blue)] h-1 cursor-pointer"
            />
            {starts.slice(1).map((s, i) => (
              <span key={i} className="absolute top-1/2 -translate-y-1/2 w-0.5 h-2.5 bg-canvas pointer-events-none" style={{ left: `${(s / total) * 100}%` }} />
            ))}
          </div>
          <div className="flex items-center gap-1 text-fg">
            <button className="size-11 grid place-items-center" onClick={() => (t >= total ? (setT(0), setPlaying(true)) : setPlaying((p) => !p))} aria-label={playing ? "Pause" : "Play"}>
              {t >= total ? <RotateCcw size={20} /> : playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <span className="t-caption font-mono text-fg2 tabular-nums">{fmt(t)} / {fmt(total)}</span>
            <span className="t-caption text-fg2 truncate ml-2 hidden sm:block">{scene.title}</span>
            <span className="flex-1" />
            <button className={`size-11 grid place-items-center ${cc ? "text-blue" : "text-fg2"}`} onClick={() => setCc((c) => !c)} aria-pressed={cc} aria-label="Captions"><Captions size={20} /></button>
            <button className="size-11 grid place-items-center text-fg2" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())} aria-label="Fullscreen"><Maximize size={20} /></button>
            <div className="relative">
              <button className="size-11 grid place-items-center text-fg2" onClick={() => setMenu((m) => !m)} aria-label="More options" aria-expanded={menu}><MoreVertical size={20} /></button>
              {menu && (
                <div className="absolute right-0 bottom-12 w-56 bg-raised border border-subtle rounded-[8px] py-1 z-10">
                  <button className="w-full text-left px-3 h-11 t-small hover:bg-subtle flex items-center gap-2" onClick={() => { setMenu(false); onRegenerate(sceneIdx); }}>
                    <RefreshCw size={16} />Regenerate this scene
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Chapters */}
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 pb-1">
        {video.scenes.map((s, i) => (
          <button key={i} onClick={() => seek(starts[i] + 0.01)} className={`shrink-0 rounded-[8px] border px-3 py-2 text-left transition-colors ${i === sceneIdx ? "border-blue bg-blue/10" : "border-subtle bg-surface hover:bg-raised"}`}>
            <span className="block t-caption text-fg3 font-mono">{fmt(starts[i])}</span>
            <span className="block t-small font-medium whitespace-nowrap">{s.title}</span>
          </button>
        ))}
      </div>

      {/* Transcript synced to playback */}
      <section aria-label="Transcript">
        <h2 className="t-h2 mb-3">Transcript</h2>
        <div className="flex flex-col gap-1">
          {video.scenes.map((s, i) => (
            <button key={i} onClick={() => seek(starts[i] + 0.01)} className={`text-left rounded-[8px] px-3 py-2 transition-colors ${i === sceneIdx ? "bg-raised" : "hover:bg-surface"}`}>
              <span className="t-caption font-mono text-fg3 mr-3">{fmt(starts[i])}</span>
              <span className={i === sceneIdx ? "text-fg" : "text-fg2"}>{s.narration}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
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
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" style={{ background: "#0E1116" }} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => <line key={"v" + i} x1={40 + i * 31.25} y1={20} x2={40 + i * 31.25} y2={150} stroke="#58C4DD" strokeOpacity="0.08" />)}
      <line x1="40" y1="140" x2="295" y2="140" stroke="#ECEFF4" strokeOpacity="0.6" />
      <line x1="40" y1="20" x2="40" y2="150" stroke="#ECEFF4" strokeOpacity="0.6" />
      {k === 2 && <path d={`${curve(fx, draw)} L ${40 + draw * 250} 140 L 40 140 Z`} fill="#5CD0B3" fillOpacity={0.25 * px} />}
      <path d={curve(fx, draw)} fill="none" stroke={k === 3 ? "#83C167" : "#58C4DD"} strokeWidth="2.5" strokeLinecap="round" />
      {px > 0 && <circle cx={40 + px * 250} cy={140 - fx(px) * 100} r="4.5" fill="#FFD54F" />}
      {k === 1 && px > 0 && (() => {
        const x = px, y = fx(x), m = 2 * x;
        return <line x1={40 + (x - 0.2) * 250} y1={140 - (y - 0.2 * m) * 100} x2={40 + (x + 0.2) * 250} y2={140 - (y + 0.2 * m) * 100} stroke="#FFD54F" strokeWidth="1.5" />;
      })()}
    </svg>
  );
}
