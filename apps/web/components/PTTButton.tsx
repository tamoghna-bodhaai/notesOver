"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Check } from "lucide-react";
import { HoldToRead } from "@/components/icons/sprout";

export type Take = { blob: Blob | null; durationMs: number; peak: number };
type Phase = "idle" | "recording" | "checking" | "ok" | "fail";

/**
 * Push-to-talk (UI §6). Hold (pointer or Space) to record; release to submit.
 * `mode="tap"` toggles instead for motor accessibility. Min hold 1s.
 */
export function PTTButton({ mode, onTake, disabled }: { mode: "hold" | "tap"; onTake: (t: Take) => Promise<{ ok: boolean; reason?: string }>; disabled?: boolean }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [level, setLevel] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const rec = useRef<{ mr: MediaRecorder | null; chunks: Blob[]; start: number; peak: number; stream: MediaStream | null; ctx: AudioContext | null; raf: number } | null>(null);
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;

  const release = useCallback((r: NonNullable<typeof rec.current>) => {
    cancelAnimationFrame(r.raf);
    if (r.mr?.state === "recording") r.mr.stop();
    r.stream?.getTracks().forEach((track) => track.stop());
    if (r.ctx && r.ctx.state !== "closed") void r.ctx.close().catch(() => {});
  }, []);
  useEffect(() => () => {
    const r = rec.current;
    rec.current = null;
    if (r) release(r);
  }, [release]);

  const start = useCallback(async () => {
    if (disabled || rec.current || phaseRef.current === "recording" || phaseRef.current === "checking") return;
    setMsg(null);
    navigator.vibrate?.(10);
    const r = { mr: null as MediaRecorder | null, chunks: [] as Blob[], start: 0, peak: 0, stream: null as MediaStream | null, ctx: null as AudioContext | null, raf: 0 };
    rec.current = r;
    setPhase("recording");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, sampleRate: 44100, echoCancellation: false, noiseSuppression: false } });
      if (rec.current !== r) { stream.getTracks().forEach((t) => t.stop()); return; }
      r.stream = stream;
      r.mr = new MediaRecorder(stream);
      r.mr.ondataavailable = (e) => r.chunks.push(e.data);
      r.mr.start();
      r.start = performance.now();
      const ctx = new AudioContext();
      r.ctx = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        let rms = 0, pk = 0;
        for (const v of buf) { rms += v * v; pk = Math.max(pk, Math.abs(v)); }
        r.peak = Math.max(r.peak, pk);
        setLevel(Math.min(1, Math.sqrt(rms / buf.length) * 6));
        r.raf = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      release(r);
      if (rec.current !== r) return;
      rec.current = null;
      setPhase("fail");
      setMsg("We need microphone access to hear you. Check your browser's permissions.");
    }
  }, [disabled, release]);

  const stop = useCallback(async () => {
    const r = rec.current;
    if (!r || phaseRef.current !== "recording") return;
    rec.current = null;
    navigator.vibrate?.(10);
    if (!r.mr || !r.start) {
      release(r);
      setPhase("idle");
      setMsg("Allow microphone access first, then record your sentence.");
      return;
    }
    const durationMs = performance.now() - r.start;
    cancelAnimationFrame(r.raf);
    setLevel(0);
    const blob: Blob | null = r.mr
      ? await new Promise((res) => { r.mr!.onstop = () => res(new Blob(r.chunks, { type: r.mr!.mimeType })); r.mr!.stop(); })
      : null;
    release(r);
    if (durationMs < 1000) { setPhase("idle"); setMsg(mode === "hold" ? "Hold the button while you read the sentence." : "Tap again once you've finished reading."); return; }
    setPhase("checking");
    const res = await onTake({ blob, durationMs, peak: r.peak });
    setPhase(res.ok ? "ok" : "fail");
    setMsg(res.ok ? null : res.reason ?? "Let's try that one again.");
    setTimeout(() => setPhase((p) => (p === "ok" || p === "fail" ? "idle" : p)), res.ok ? 700 : 900);
  }, [mode, onTake, release]);

  // Spacebar PTT on web.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || (e.target as HTMLElement).closest("input,textarea,button,a")) return;
      e.preventDefault();
      if (mode === "tap") (phaseRef.current === "recording" ? stop() : start());
      else start();
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space" && mode === "hold") { e.preventDefault(); stop(); } };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [mode, start, stop]);

  const recording = phase === "recording";
  const handlers =
    mode === "hold"
      ? { onPointerDown: (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); start(); }, onPointerUp: stop, onPointerCancel: stop, onContextMenu: (e: React.MouseEvent) => e.preventDefault() }
      : { onClick: () => (recording ? stop() : start()) };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative grid place-items-center size-36">
        {/* Radial waveform ring driven by input level */}
        <span
          aria-hidden
          className="absolute rounded-full border-2 border-yellow transition-[transform,opacity] duration-[120ms]"
          style={{ inset: 22, transform: `scale(${1 + level * 0.5})`, opacity: recording ? 0.25 + level * 0.6 : 0 }}
        />
        <button
          type="button"
          disabled={disabled || phase === "checking"}
          aria-label={recording ? "Recording. Release to finish" : mode === "hold" ? "Hold to read" : "Tap to start reading"}
          aria-pressed={recording}
          className={`relative size-20 md:size-20 max-md:size-24 rounded-full grid place-items-center touch-none select-none transition-[transform,background-color] duration-[120ms] ease-smooth disabled:opacity-50 ${
            recording ? "bg-yellow text-on-accent scale-[1.08] glow-yellow" : phase === "ok" ? "bg-teal text-on-accent" : "bg-raised text-purple border border-subtle hover:bg-subtle"
          } ${phase === "fail" ? "shake" : ""}`}
          {...handlers}
        >
          {phase === "ok" ? <Check size={32} strokeWidth={2.5} /> : <HoldToRead size={32} aria-hidden />}
          {recording && <span className="absolute top-2 right-2 size-3 rounded-full bg-red animate-pulse" aria-hidden />}
        </button>
      </div>
      <p className="t-small text-fg2 h-5" aria-live="polite">
        {recording ? (mode === "hold" ? "Listening… release when done" : "Listening… tap to finish") : phase === "checking" ? "Checking…" : mode === "hold" ? "Hold to read" : "Tap to read"}
      </p>
      <p role="alert" className="t-small text-red min-h-5 text-center max-w-xs">{msg}</p>
    </div>
  );
}
