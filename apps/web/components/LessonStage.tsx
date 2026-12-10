"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minimize, X } from "lucide-react";
import { MathText } from "@/components/ui";
import { PresentDock } from "@/components/PresentDock";
import type { LessonOutlineItem, LessonStep } from "@/lib/lessonOrder";

const itemKind = (item: LessonOutlineItem) => item.exampleFor ? "Worked example" : item.kind === "problem" ? "Problem" : item.kind === "topic" ? "Topic" : "Concept";

const label = (step: LessonStep, i: number) =>
  step.kind === "exercise" ? step.title : step.item.title || `${itemKind(step.item)} ${i + 1}`;

/** One lesson step at a time with a jump list, shared by classroom mode and student links. */
export function Stage({ title, steps, i, setI, children, exit, presenting = false }: { title: string; steps: LessonStep[]; i: number; setI: (n: number) => void; children: ReactNode; exit?: string; presenting?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const step = steps[i];
  const it = step.kind === "video" ? step.item : null;
  const unit = steps.some((entry) => entry.kind === "exercise") ? "step" : "video";
  const ctl = "h-10 min-w-10 px-2 inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-subtle bg-surface t-small font-medium hover:bg-raised disabled:opacity-40 disabled:pointer-events-none";
  const description = it && (
    <div className={`${it.exampleFor ? "mb-4" : "mt-4"} ${presenting ? "present-scale" : ""}`}>
      <p className="t-caption text-fg2">{itemKind(it)}</p>
      {it.title && <p className="font-medium mt-1">{it.title}</p>}
      {it.kind === "problem" && <MathText text={it.text} className="mt-1 text-fg2" />}
    </div>
  );
  const outline = (
    <section className={presenting ? "mt-28" : "mt-5"}>
      <h2 className={`${presenting ? "t-small" : "t-caption"} text-fg2 mb-2`}>Lesson outline</h2>
      <ol className="flex flex-wrap gap-2">
        {steps.map((entry, index) => {
          const example = entry.kind === "video" && entry.item.exampleFor ? entry.item : null;
          return <li key={entry.id}>
            <button onClick={() => setI(index)} aria-current={index === i ? "step" : undefined}
              title={label(entry, index)} className={`${presenting ? "min-h-11 px-4" : "min-h-9 px-3 t-small"} rounded-full border transition-colors ${index === i ? "border-transparent bg-chip text-on-chip font-medium" : "border-subtle bg-surface text-fg2 hover:text-fg hover:bg-raised"}`}>
              {index + 1}. {example ? "Worked example" : label(entry, index)}
              {example?.title && <span className="sr-only"> · {example.title}</span>}
            </button>
          </li>;
        })}
      </ol>
    </section>
  );
  return (
    <div ref={root} className={`w-full mx-auto ${full ? "max-w-none h-dvh overflow-auto bg-canvas p-6" : presenting ? "max-w-[1600px]" : "max-w-[1100px]"} ${presenting ? "pb-28" : ""}`}>
      {presenting && (
        <PresentDock steps={steps.map((entry, index) => ({ id: entry.id, label: entry.kind === "video" && entry.item.exampleFor ? `Worked example${entry.item.title ? ` · ${entry.item.title}` : ""}` : label(entry, index) }))}
          i={i} setI={setI} unit={unit} full={full} exit={exit}
          onFullscreen={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())} />
      )}
      {presenting ? (
        <div className="flex items-baseline gap-3 mb-3 flex-wrap">
          <h1 className="t-h1 md:text-[28px] md:leading-[36px] flex-1 min-w-40 truncate">{title}</h1>
          <span className="t-small text-fg2">{label(step, i)}</span>
        </div>
      ) : (
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <h1 className={`${presenting ? "t-h1 md:text-[28px] md:leading-[36px]" : "t-h2"} flex-1 min-w-40 truncate`}>{title}</h1>
        <span className={`${presenting ? "" : "t-small"} text-fg2`} aria-live="polite">{unit === "step" ? "Step" : "Video"} {i + 1} of {steps.length}<span className="sr-only">: {label(step, i)}</span></span>
        <button aria-label={`Previous ${unit}`} title="Previous (←)" disabled={i === 0} onClick={() => setI(i - 1)} className={ctl}><ChevronLeft size={18} aria-hidden /></button>
        <button aria-label={`Next ${unit}`} title="Next (→)" disabled={i >= steps.length - 1} onClick={() => setI(i + 1)} className={ctl}><ChevronRight size={18} aria-hidden /></button>
        {presenting && (
          <button className={ctl} aria-pressed={full} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())}>
            {full ? <Minimize size={16} aria-hidden /> : <Maximize size={16} aria-hidden />}<span className="hidden sm:inline">{full ? "Exit full screen" : "Full screen"}</span>
          </button>
        )}
        {exit && <Link href={exit} className={ctl}><X size={16} aria-hidden /><span className="hidden sm:inline">Exit</span><span className="sr-only sm:hidden">Exit presentation</span></Link>}
      </div>
      )}
      {it?.exampleFor && description}
      {/* On a projector the video fills the screen height and leaves the outline in view. */}
      <div className={presenting && it ? "mx-auto" : presenting ? "present-scale" : undefined}
        style={presenting && it ? { maxWidth: `min(100%, calc((100dvh - ${full ? 15.5 : 18}rem) * 16 / 9))` } : undefined}>
        {children}
      </div>
      {/* Presenting, the outline sits right under the player so the next step stays on screen. */}
      {presenting && outline}
      {!it?.exampleFor && description}
      {!presenting && outline}
      {presenting && <p className="mt-6 t-caption text-fg2 font-normal">Use ← and → or a presentation clicker to move between {unit}s. Tap the white pill in the dock to jump anywhere.</p>}
    </div>
  );
}
