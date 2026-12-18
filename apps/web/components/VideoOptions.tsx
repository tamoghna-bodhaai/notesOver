"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Menu, MenuItem, MenuSection, focusChecked, moveInMenu } from "@/components/Menu";
import { PRESETS, SCRIPT_LANGUAGES, presetById } from "@/lib/presets";
import { useCanClone, useStore } from "@/lib/store";
import type { Video } from "@/lib/types";

type Choice<T> = { v: T; label: string; hint: string };
const DEPTHS: Choice<Video["length"]>[] = [
  { v: "short", label: "Quick", hint: "Up to ~2 min, just the key idea" },
  { v: "medium", label: "Standard", hint: "Up to ~4 min, built from first principles" },
  { v: "deep", label: "Deep dive", hint: "Up to ~7 min, every step" },
];
const STYLES: Choice<Video["style"]>[] = [
  { v: "intuitive", label: "Intuitive", hint: "Pictures first" },
  { v: "rigorous", label: "Rigorous", hint: "Every algebra step" },
  { v: "eli5", label: "ELI5", hint: "Simple words and pictures, for a first-timer" },
];

type Options = { narrator: string; length: Video["length"]; style: Video["style"]; examples?: boolean };
type Props = Options & {
  /** Set when something else decides the style, e.g. "Style from material": the style choice is hidden. */ styleFrom?: string;
  onChange: (o: Partial<Options>) => void;
};

const narratorName = (id: string) => {
  const p = presetById(id);
  return p ? `${p.label} · ${p.languageLabel === "English (Indian)" ? "English" : p.languageLabel}` : "My voice";
};

/** Three choices side by side, with the chosen one explained underneath. Arrow keys move between them. */
function Segments<T extends string>({ label, value, items, onPick }: { label: string; value: T; items: Choice<T>[]; onPick: (v: T) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div>
      <p className="t-caption text-fg2" aria-hidden>{label}</p>
      <div ref={ref} role="radiogroup" aria-label={label} className="mt-1.5 grid grid-cols-3 rounded-full bg-raised p-1"
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = items[(items.findIndex((x) => x.v === value) + step + items.length) % items.length].v;
          onPick(next);
          ref.current?.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
        }}>
        {items.map((x) => (
          <button key={x.v} type="button" role="radio" data-value={x.v} aria-checked={value === x.v} tabIndex={value === x.v ? 0 : -1} title={x.hint} onClick={() => onPick(x.v)}
            className={`h-10 md:h-8 rounded-full t-small font-medium transition-colors ${value === x.v ? "bg-surface text-fg" : "text-fg2 hover:text-fg"}`}>{x.label}</button>
        ))}
      </div>
      <p className="mt-1.5 t-caption font-normal text-fg3">{items.find((x) => x.v === value)?.hint}</p>
    </div>
  );
}

function Settings({ narrator, length, style, examples = false, styleFrom, onChange }: Props) {
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const canClone = useCanClone();
  const [picking, setPicking] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const narratorButton = useRef<HTMLButtonElement>(null);
  const wasPicking = useRef(false);
  // Focus follows between the settings and the narrator list, so the keyboard never loses its place.
  useEffect(() => {
    if (picking) focusChecked(list.current);
    else if (wasPicking.current) narratorButton.current?.focus();
    wasPicking.current = picking;
  }, [picking]);
  const pick = (id: string) => { onChange({ narrator: id }); setPicking(false); };

  if (picking) return (
    <div className="p-1.5">
      <button type="button" onClick={() => setPicking(false)} aria-label="Back to video settings" className="flex min-h-11 w-full items-center gap-1.5 rounded-[12px] px-2 t-small font-semibold hover:bg-raised md:min-h-9">
        <ChevronLeft size={16} aria-hidden />Narrator
      </button>
      <div ref={list} role="menu" aria-label="Narrator" onKeyDown={(e) => moveInMenu(e, list.current)}>
        {canClone && <>
          <MenuSection>Your voice</MenuSection>
          <MenuItem selected={narrator === "clone"} onClick={() => pick("clone")} title="My voice" hint={cloneReady ? "Your cloned narrator" : "Not set up yet: you'll get a preview only"} />
        </>}
        {SCRIPT_LANGUAGES.map((lang) => {
          const group = PRESETS.filter((p) => p.language === lang);
          return (
            <div key={lang} role="presentation">
              <MenuSection>{group[0].languageLabel}</MenuSection>
              {group.map((p) => <MenuItem key={p.id} selected={narrator === p.id} onClick={() => pick(p.id)} title={<>{p.label} <span className="text-fg3 font-normal">· {p.gender}</span></>} hint={p.blurb} />)}
            </div>
          );
        })}
      </div>
    </div>
  );

  // ELI5 always weaves in examples, unless the material decides the style.
  const eli5 = style === "eli5" && !styleFrom;
  const withExamples = examples || eli5;
  return (
    <div className="flex flex-col gap-4 p-4">
      <button ref={narratorButton} type="button" onClick={() => setPicking(true)} className="-mx-2 -my-1.5 flex min-h-11 items-center gap-2 rounded-[12px] px-2 py-1 text-left hover:bg-raised">
        <span className="min-w-0 flex-1">
          <span className="block t-caption text-fg2">Narrator</span>
          <span className="block truncate t-small font-medium text-fg">{narratorName(narrator)}</span>
        </span>
        <ChevronRight size={16} className="shrink-0 text-fg2" aria-hidden />
      </button>
      <Segments label="Depth" value={length} items={DEPTHS} onPick={(v) => onChange({ length: v })} />
      {styleFrom
        ? <div><p className="t-caption text-fg2">Style</p><p className="mt-1 t-caption font-normal text-fg3">{styleFrom}. Switch the script source to AI generated to choose one here.</p></div>
        : <Segments label="Style" value={style} items={STYLES} onPick={(v) => onChange({ style: v })} />}
      <button type="button" role="switch" aria-checked={withExamples} aria-disabled={eli5 || undefined} onClick={eli5 ? undefined : () => onChange({ examples: !examples })}
        className={`flex min-h-11 items-center gap-3 border-t border-subtle pt-3 text-left ${eli5 ? "cursor-default" : ""}`}>
        <span className="min-w-0 flex-1">
          <span className="block t-small font-medium text-fg">With examples</span>
          <span className="block t-caption font-normal text-fg3">{eli5 ? "ELI5 always includes examples" : "Explain, show an example, move on. A little longer"}</span>
        </span>
        <span aria-hidden className={`flex h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors ${withExamples ? "justify-end bg-blue" : "bg-fg3"}`}><span className="size-4 rounded-full bg-surface" /></span>
      </button>
    </div>
  );
}

/**
 * Narrator, depth, style and examples behind one button that sums them up. Shared by the composer, the video proposal card and the lesson page.
 * `quiet` is for the composer's toolbar, which must be a `@container`: the summary drops the style, then the narrator, as it narrows.
 */
export function VideoOptions({ quiet = false, ...o }: Props & { quiet?: boolean }) {
  const depth = (DEPTHS.find((d) => d.v === o.length) ?? DEPTHS[1]).label;
  const style = o.styleFrom ?? (STYLES.find((s) => s.v === o.style) ?? STYLES[0]).label;
  const examples = o.examples && (o.styleFrom || o.style !== "eli5") ? " · Examples" : "";
  const name = presetById(o.narrator)?.label ?? "My voice";
  return (
    <Menu dialog variant={quiet ? "quiet" : "pill"} label={`Video settings: ${narratorName(o.narrator)} · ${depth} · ${style}${examples}`}
      trigger={<span className="min-w-0 truncate">
        <span className={quiet ? "hidden @min-[22.5rem]:inline" : ""}>{name} · </span>{depth}<span className={quiet ? "hidden @md:inline" : ""}> · {style}{examples}</span>
      </span>}>
      {() => <Settings {...o} />}
    </Menu>
  );
}
