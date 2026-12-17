"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronUp, Maximize, Minimize, X } from "lucide-react";

type Step = { id: string; label: string };

/**
 * Present dock: a floating ink pill for classroom projection (Sage "signature component").
 * The current step expands into a labelled white pill that opens the step list; prev/next and full screen
 * stay as large icon targets for a smartboard, and Exit sits apart so nobody hits it by accident.
 * While a video plays and the pointer is idle it slides away (like the player's own controls), so it never covers the lesson.
 */
export function PresentDock({ steps, i, setI, unit, full, onFullscreen, exit }: {
  steps: Step[]; i: number; setI: (n: number) => void; unit: "video" | "step";
  full: boolean; onFullscreen: () => void; exit?: string;
}) {
  const [open, setOpen] = useState(false);
  const [awake, setAwake] = useState(true);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);

  // Wake on any pointer or key activity; rest after 3s of quiet unless the list is open or focus is inside.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setAwake(true);
      clearTimeout(timer);
      timer = setTimeout(() => setAwake(false), 3000);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => { clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, wake)); };
  }, []);

  // Any <video> on the page playing? Media events don't bubble, so listen in the capture phase.
  useEffect(() => {
    const sync = () => setPlaying([...document.querySelectorAll("video")].some((v) => !v.paused && !v.ended));
    const events = ["play", "pause", "ended", "emptied"] as const;
    events.forEach((e) => document.addEventListener(e, sync, true));
    return () => events.forEach((e) => document.removeEventListener(e, sync, true));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); current.current?.focus(); } };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const step = steps[i];
  const resting = playing && !awake && !open;
  const icon = "size-12 grid place-items-center rounded-full text-[#f8faf5] hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors";
  const listId = "present-dock-steps";

  return (
    <>
    {/* Fade band: content that scrolls under the dock dissolves into the canvas instead of being sliced by it. */}
    <div aria-hidden className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 h-36 bg-gradient-to-t from-canvas from-35% via-canvas/85 to-transparent transition-opacity duration-[320ms] ease-smooth ${resting ? "opacity-0" : "opacity-100"}`} />
    <div ref={root}
      onFocusCapture={() => setAwake(true)}
      className={`fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 pointer-events-none transition-[opacity,transform] duration-[320ms] ease-smooth ${resting ? "opacity-0 translate-y-4" : "opacity-100"}`}>
      <div className={`relative flex items-center gap-2 max-w-full ${resting ? "" : "pointer-events-auto"}`}>
        {open && (
          <div id={listId} role="menu" aria-label={`Jump to a ${unit}`}
            className="absolute bottom-full mb-3 left-0 w-[min(28rem,calc(100vw-2rem))] max-h-[55vh] overflow-y-auto rounded-[24px] bg-[#1c211d] p-2 shadow-2xl shadow-black/30">
            {steps.map((s, n) => (
              <button key={s.id} role="menuitem" autoFocus={n === i} onClick={() => { setI(n); setOpen(false); current.current?.focus(); }}
                aria-current={n === i ? "step" : undefined}
                className={`w-full min-h-12 flex items-center gap-3 rounded-full px-3 text-left text-[15px] transition-colors ${n === i ? "bg-[#c8eb8a] text-[#18201a] font-medium" : "text-[#e3e9dd] hover:bg-white/10"}`}>
                <span className={`shrink-0 w-7 text-center font-mono text-[13px] ${n === i ? "" : "text-[#a3b0a2]"}`}>{n + 1}</span>
                <span className="truncate">{s.label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1 rounded-full bg-[#1c211d] p-1.5 shadow-xl shadow-black/20 min-w-0">
          <button className={icon} aria-label={`Previous ${unit}`} title="Previous (←)" disabled={i === 0} onClick={() => setI(i - 1)}>
            <ChevronLeft size={22} aria-hidden />
          </button>
          <button aria-label={`Step picker · ${i + 1}/${steps.length} ${step?.label}`} ref={current} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? listId : undefined}
            title="Jump to another step"
            className="h-12 min-w-0 flex items-center gap-3 rounded-full bg-[#f8faf5] pl-1.5 pr-4 text-[#18201a] hover:bg-white transition-colors">
            <span className="shrink-0 h-9 min-w-9 px-2 rounded-full bg-[#c8eb8a] grid place-items-center font-mono text-[13px] font-medium tabular-nums">{i + 1}/{steps.length}</span>
            <span className="truncate text-[15px] font-medium max-w-[min(22rem,45vw)]" aria-live="polite">{step?.label}</span>
            <ChevronUp size={16} aria-hidden className={`shrink-0 transition-transform ${open ? "" : "rotate-180"}`} />
          </button>
          <button className={icon} aria-label={`Next ${unit}`} title="Next (→)" disabled={i >= steps.length - 1} onClick={() => setI(i + 1)}>
            <ChevronRight size={22} aria-hidden />
          </button>
          <span aria-hidden className="mx-0.5 h-6 w-px bg-white/15 hidden sm:block" />
          <button className={`${icon} hidden sm:grid`} aria-pressed={full} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={onFullscreen}>
            {full ? <Minimize size={20} aria-hidden /> : <Maximize size={20} aria-hidden />}
          </button>
        </div>

        {exit && (
          <Link href={exit} aria-label="Exit presentation" title="Exit presentation"
            className="shrink-0 size-[60px] grid place-items-center rounded-full bg-[#1c211d] text-[#f8faf5] shadow-xl shadow-black/20 hover:bg-[#2a312b] transition-colors">
            <X size={20} aria-hidden />
          </Link>
        )}
      </div>
    </div>
    </>
  );
}
