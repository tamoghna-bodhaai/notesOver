"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Loader2, Check } from "lucide-react";
import { PRESETS, SAMPLE_LANGUAGE_TAGS, SCRIPT_LANGUAGES, type VoicePreset } from "@/lib/presets";

const BARS = 36;

/** Stable, voice-specific waveform heights (px) so each narrator has its own silhouette. */
function waveFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: BARS }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const envelope = Math.sin(((i + 1) / (BARS + 1)) * Math.PI) * 0.6 + 0.4;
    return Math.round(5 + ((h >>> 16) % 20) * envelope);
  });
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Signature narrator swatches. The playing voice turns ink, its waveform fills
 * lime as the sample plays and the line being spoken appears underneath.
 * Samples are generated once on the server, then cached.
 */
export function PresetPicker({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const raf = useRef(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [pos, setPos] = useState({ t: 0, d: 0 });
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => () => { audio.current?.pause(); cancelAnimationFrame(raf.current); }, []);

  const stop = () => { audio.current?.pause(); cancelAnimationFrame(raf.current); setPlaying(null); setLoading(null); };

  const play = (p: VoicePreset) => {
    setErr(null);
    if (playing === p.id || loading === p.id) return stop();
    stop();
    const a = new Audio(`/api/voice/presets/${p.id}`);
    audio.current = a;
    setLoading(p.id);
    setPos({ t: 0, d: 0 });
    const tick = () => {
      if (audio.current !== a) return;
      setPos({ t: a.currentTime, d: Number.isFinite(a.duration) ? a.duration : 0 });
      if (!a.paused) raf.current = requestAnimationFrame(tick);
    };
    a.onplaying = () => { if (audio.current !== a) return; setLoading(null); setPlaying(p.id); tick(); };
    a.onended = () => { if (audio.current !== a) return; tick(); setPlaying(null); };
    a.onerror = () => { if (audio.current !== a) return; setLoading(null); setPlaying(null); setErr("Couldn't load that sample. Is OPENROUTER_API_KEY set on the server?"); };
    a.play().catch(() => {});
  };

  return (
    <div className="flex flex-col gap-5">
      {SCRIPT_LANGUAGES.map((lang) => {
        const group = PRESETS.filter((p) => p.language === lang);
        return (
          <section key={lang} aria-label={group[0].languageLabel}>
            <h3 className="t-caption text-fg3 mb-2">{group[0].languageLabel}</h3>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-3 items-start">
              {group.map((p) => (
                <Swatch key={p.id} preset={p} selected={value === p.id} playing={playing === p.id} loading={loading === p.id}
                  progress={playing === p.id && pos.d ? pos.t / pos.d : 0} time={playing === p.id ? pos : null}
                  onPlay={() => play(p)} onChoose={() => onChange(p.id)} />
              ))}
            </div>
          </section>
        );
      })}
      <p role="alert" className="t-small text-red min-h-5">{err}</p>
    </div>
  );
}

function Swatch({ preset: p, selected, playing, loading, progress, time, onPlay, onChoose }: {
  preset: VoicePreset; selected: boolean; playing: boolean; loading: boolean; progress: number;
  time: { t: number; d: number } | null; onPlay: () => void; onChoose: () => void;
}) {
  const active = playing || loading;
  const wave = useMemo(() => waveFor(p.id), [p.id]);
  const lit = Math.round(progress * BARS);
  return (
    <div className={`rounded-[22px] p-4 transition-colors duration-300 ${
      active ? "bg-[#1c211d] text-[#f8faf5] elev-1" : selected ? "bg-chip text-on-chip" : "border border-subtle bg-surface"}`}>
      <div className="flex flex-wrap gap-3 items-center">
        <button type="button" onClick={onPlay}
          aria-label={active ? `Stop ${p.label}` : `Play a sample of ${p.label}`}
          className={`size-11 shrink-0 rounded-full grid place-items-center transition-colors ${
            active ? "bg-[#c8eb8a] text-[#1c211d]" : selected ? "bg-surface text-blue hover:brightness-95" : "bg-raised text-blue hover:bg-chip"}`}>
          {loading ? <Loader2 size={18} className="animate-spin" aria-hidden /> : playing ? <Pause size={18} aria-hidden /> : <Play size={18} className="translate-x-px" aria-hidden />}
        </button>
        <div className="flex-1 min-w-32 [overflow-wrap:anywhere]">
          <p className="font-medium">{p.label} <span className="t-small capitalize">· {p.gender}</span></p>
          <p className={`t-small ${active ? "text-[#c9d3c1]" : selected ? "" : "text-fg2"}`}>{p.blurb}</p>
        </div>
        <button type="button" onClick={onChoose} aria-label={`${selected ? "Default" : "Use"} ${p.label}, ${p.languageLabel}`} aria-pressed={selected}
          className={`h-9 px-3.5 rounded-full t-small font-medium shrink-0 transition-colors ${
            selected ? (active ? "bg-[#c8eb8a] text-[#1c211d]" : "bg-blue text-on-accent")
              : active ? "bg-white/10 text-[#f8faf5] hover:bg-white/20" : "bg-raised hover:bg-chip"}`}>
          {selected ? <span className="inline-flex items-center gap-1"><Check size={14} aria-hidden />Default</span> : "Use"}
        </button>
      </div>

      {active && (
        <div className="mt-4 fade-up">
          <div className="flex items-center gap-3">
            <div aria-hidden className="flex flex-1 items-center gap-[3px] h-7">
              {wave.map((h, i) => (
                <span key={i} className={`flex-1 max-w-[4px] rounded-full transition-colors duration-150 ${i < lit ? "bg-[#c8eb8a]" : "bg-[#4a5a4c]"} ${loading ? "animate-pulse" : ""}`}
                  style={{ height: h }} />
              ))}
            </div>
            <span className="font-mono t-caption tabular-nums text-[#c9d3c1] shrink-0" aria-live="off">
              {loading ? "Loading…" : time ? `${clock(time.t)} / ${clock(time.d)}` : ""}
            </span>
          </div>
          <p lang={SAMPLE_LANGUAGE_TAGS[p.language]}
            className="mt-3 t-small italic leading-relaxed text-[#f8faf5]">&ldquo;{p.sample}&rdquo;</p>
        </div>
      )}
    </div>
  );
}

/** Compact select for per-video choice. */
export function NarratorSelect({ value, onChange, cloneReady, canClone = false }: { value: string; onChange: (v: string) => void; cloneReady: boolean; canClone?: boolean }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="t-small font-medium">Narrator</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-11 rounded-[8px] bg-raised border border-subtle px-3 t-small">
        {canClone && <option value="clone">{cloneReady ? "My voice" : "My voice (not set up yet)"}</option>}
        {SCRIPT_LANGUAGES.map((lang) => {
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
