"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minimize, X } from "lucide-react";
import { MathText } from "@/components/ui";

export type StageItem = { id: string; kind: string; text: string; title?: string; status: string };

const GROUPS = [{ kind: "topic", label: "Topics" }, { kind: "concept", label: "Concept visuals" }, { kind: "problem", label: "Problems" }] as const;
const rank = (k: string) => { const r = GROUPS.findIndex((g) => g.kind === k); return r < 0 ? GROUPS.length : r; };
/** Lesson order within each kind, kinds in teaching order: topics, concepts, problems. Callers index into this. */
export const byKind = <T extends { kind: string }>(items: T[]) => items.map((x, n) => ({ x, n })).sort((a, b) => rank(a.x.kind) - rank(b.x.kind) || a.n - b.n).map((e) => e.x);

/** One lesson video at a time with the problem under it and a jump list; used by classroom mode and student links. */
export function Stage({ title, items, it, i, setI, src, exit, presenting = false }: { title: string; items: StageItem[]; it: StageItem; i: number; setI: (n: number) => void; src: string; exit?: string; presenting?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const label = (x: StageItem, n: number) => x.title || `${x.kind === "problem" ? "Problem" : x.kind === "topic" ? "Topic" : "Concept"} ${n + 1}`;
  const ctl = "h-10 min-w-10 px-2 inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-subtle bg-surface t-small font-medium hover:bg-raised disabled:opacity-40 disabled:pointer-events-none";
  return (
    <div ref={root} className={`w-full mx-auto ${full ? "max-w-none h-dvh overflow-auto bg-canvas p-6" : "max-w-[1100px]"}`}>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <h1 className="t-h2 flex-1 min-w-40 truncate">{title}</h1>
        <span className="t-small text-fg2" aria-live="polite">Video {i + 1} of {items.length}<span className="sr-only">: {label(it, i)}</span></span>
        <button aria-label="Previous video" title="Previous (←)" disabled={i === 0} onClick={() => setI(i - 1)} className={ctl}><ChevronLeft size={18} aria-hidden /></button>
        <button aria-label="Next video" title="Next (→)" disabled={i >= items.length - 1} onClick={() => setI(i + 1)} className={ctl}><ChevronRight size={18} aria-hidden /></button>
        {presenting && (
          <button className={ctl} aria-pressed={full} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())}>
            {full ? <Minimize size={16} aria-hidden /> : <Maximize size={16} aria-hidden />}<span className="hidden sm:inline">{full ? "Exit full screen" : "Full screen"}</span>
          </button>
        )}
        {exit && <Link href={exit} className={ctl}><X size={16} aria-hidden /><span className="hidden sm:inline">Exit</span><span className="sr-only sm:hidden">Exit presentation</span></Link>}
      </div>
      <video key={it.id} src={src} controls autoPlay aria-label={label(it, i)} className="w-full rounded-[10px] bg-black aspect-video" />
      <div className="mt-4">
        <p className="t-caption text-fg2">{it.kind === "problem" ? "Problem" : it.kind === "topic" ? "Topic" : "Concept"}</p>
        {it.title && <p className="font-medium mt-1">{it.title}</p>}
        {it.kind === "problem" && <MathText text={it.text} className="mt-1 text-fg2" />}
      </div>
      <div className="mt-5 flex flex-col gap-4">
        {[...GROUPS, { kind: "", label: "Other" }].map((g) => {
          const group = items.map((x, n) => ({ x, n })).filter(({ x }) => g.kind ? x.kind === g.kind : rank(x.kind) === GROUPS.length);
          if (!group.length) return null;
          return (
            <section key={g.label}>
              <h2 className="t-caption text-fg2 mb-2">{g.label} · {group.length}</h2>
              <div className="flex flex-wrap gap-2">
                {group.map(({ x, n }, k) => (
                  <button key={x.id} onClick={() => setI(n)} aria-current={n === i ? "true" : undefined}
                    title={x.title || undefined} className={`min-h-9 px-3 rounded-full border t-small ${n === i ? "border-blue bg-blue/10 text-fg" : "border-subtle text-fg2 hover:text-fg"}`}>
                    {k + 1}. {(x.title || g.label).slice(0, 28)}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {presenting && <p className="mt-6 t-caption text-fg2 font-normal">Tip: use ← and → (or a presentation clicker) to move between videos.</p>}
    </div>
  );
}
