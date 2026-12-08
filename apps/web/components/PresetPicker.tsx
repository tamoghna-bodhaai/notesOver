"use client";
import { useRef, useState } from "react";
import { Play, Pause, Loader2, Check } from "lucide-react";
import { PRESETS, type VoicePreset } from "@/lib/presets";

const LANG_ORDER = ["hinglish", "hindi", "bengali", "en-IN"] as const;

/** Grid of preset narrators with an on-demand sample (generated once on the server, then cached). */
export function PresetPicker({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const play = (p: VoicePreset) => {
    setErr(null);
    if (playing === p.id) { audio.current?.pause(); setPlaying(null); return; }
    audio.current?.pause();
    const a = new Audio(`/api/voice/presets/${p.id}`);
    audio.current = a;
    setLoading(p.id);
    a.oncanplay = () => { setLoading(null); setPlaying(p.id); };
    a.onended = () => setPlaying(null);
    a.onerror = () => { setLoading(null); setPlaying(null); setErr("Couldn't load that sample. Is OPENROUTER_API_KEY set on the server?"); };
    a.play().catch(() => {});
  };

  return (
    <div className="flex flex-col gap-5">
      {LANG_ORDER.map((lang) => {
        const group = PRESETS.filter((p) => p.language === lang);
        return (
          <section key={lang} aria-label={group[0].languageLabel}>
            <h3 className="t-caption text-fg3 mb-2">{group[0].languageLabel}</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {group.map((p) => {
                const selected = value === p.id;
                return (
                  <div key={p.id} className={`rounded-[10px] border p-4 flex gap-3 items-start transition-colors ${selected ? "border-purple bg-purple/10" : "border-subtle bg-surface"}`}>
                    <button
                      type="button" onClick={() => play(p)}
                      aria-label={playing === p.id ? `Pause ${p.label}` : `Play a sample of ${p.label}`}
                      className="size-11 shrink-0 rounded-full grid place-items-center bg-raised text-purple hover:bg-subtle"
                    >
                      {loading === p.id ? <Loader2 size={18} className="animate-spin" /> : playing === p.id ? <Pause size={18} /> : <Play size={18} />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium">{p.label} <span className="t-small text-fg3 capitalize">· {p.gender}</span></p>
                      <p className="t-small text-fg2">{p.blurb}</p>
                    </div>
                    <button
                      type="button" onClick={() => onChange(p.id)} aria-pressed={selected}
                      className={`h-9 px-3 rounded-[8px] t-small font-medium shrink-0 ${selected ? "bg-purple text-on-accent" : "bg-raised hover:bg-subtle"}`}
                    >
                      {selected ? <span className="inline-flex items-center gap-1"><Check size={14} />Chosen</span> : "Use"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      <p role="alert" className="t-small text-red min-h-5">{err}</p>
    </div>
  );
}

/** Compact select for per-video choice. */
export function NarratorSelect({ value, onChange, cloneReady }: { value: string; onChange: (v: string) => void; cloneReady: boolean }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="t-small font-medium">Narrator</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-11 rounded-[8px] bg-raised border border-subtle px-3 t-small">
        <option value="clone">{cloneReady ? "My voice" : "My voice (not set up yet)"}</option>
        {LANG_ORDER.map((lang) => {
          const group = PRESETS.filter((p) => p.language === lang);
          return (
            <optgroup key={lang} label={group[0].languageLabel}>
              {group.map((p) => <option key={p.id} value={p.id}>{p.label} ({p.gender}): {p.languageLabel}</option>)}
            </optgroup>
          );
        })}
      </select>
    </label>
  );
}
