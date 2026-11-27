"use client";
import { useState } from "react";
import { ShieldCheck, Volume2, RotateCcw, Check, Loader2 } from "lucide-react";
import { Button, ButtonLink, Card } from "@/components/ui";
import { PTTButton, type Take } from "@/components/PTTButton";
import { CONSENT_TEXT, VOICE_PROMPTS, cloneVoice, resetVoice, setConsent, submitClip, updateSettings, useHydrated, useStore } from "@/lib/store";

const EMOTION_COLOR: Record<string, string> = { Curious: "text-blue", Excited: "text-yellow", Calm: "text-teal", Emphatic: "text-purple", Questioning: "text-green" };

export default function VoicePage() {
  const hydrated = useHydrated();
  const voice = useStore((s) => s.voice);
  const mode = useStore((s) => s.settings.pttMode);
  const [consentStep, setConsentStep] = useState<"intro" | "record">("intro");
  const [cloning, setCloning] = useState(false);

  if (!hydrated) return null;

  const remaining = VOICE_PROMPTS.filter((p) => !voice.clipsDone.includes(p.id));
  const current = remaining[0];
  const done = voice.clipsDone.length;
  const total = VOICE_PROMPTS.length;

  const ModeToggle = (
    <button className="t-small text-fg2 hover:text-fg underline underline-offset-4 h-11" onClick={() => updateSettings({ pttMode: mode === "hold" ? "tap" : "hold" })}>
      {mode === "hold" ? "Prefer tap to start / stop?" : "Switch to hold to talk"}
    </button>
  );

  // 1. Consent
  if (!voice.consent) {
    if (consentStep === "intro")
      return (
        <div className="max-w-lg mx-auto text-center flex flex-col items-center gap-5 py-6 md:py-12">
          <span className="grid place-items-center size-14 rounded-full bg-purple/15 text-purple"><ShieldCheck size={28} strokeWidth={1.75} /></span>
          <h1 className="t-display">Your voice, only yours</h1>
          <p className="text-fg2">You&apos;ll read {total} short sentences. We build a voice model from them so your videos sound like you. You can delete it any time in Settings.</p>
          <ul className="text-left t-small text-fg2 flex flex-col gap-2 self-stretch bg-surface border border-subtle rounded-[14px] p-4">
            <li className="flex gap-2"><Check size={16} className="text-teal mt-0.5 shrink-0" />Find a quiet room and hold the device about a hand&apos;s width away.</li>
            <li className="flex gap-2"><Check size={16} className="text-teal mt-0.5 shrink-0" />Read naturally, with the feeling shown on each card.</li>
            <li className="flex gap-2"><Check size={16} className="text-teal mt-0.5 shrink-0" />Only clone your own voice. We ask you to say that out loud first.</li>
          </ul>
          <Button className="w-full sm:w-auto" onClick={() => setConsentStep("record")}>I understand, continue</Button>
        </div>
      );
    return (
      <Focused progress={null}>
        <p className="t-caption text-purple uppercase">Spoken consent</p>
        <p className="font-serif text-[24px] md:text-[28px] leading-[36px] md:leading-[40px] max-w-[60ch] text-center">&ldquo;{CONSENT_TEXT}&rdquo;</p>
        <div className="mt-auto pt-8">
          <PTTButton mode={mode} onTake={async (t: Take) => { const r = await submitClip("consent", t.blob, t.durationMs, t.peak); if (r.ok) setConsent(); return r; }} />
        </div>
        {ModeToggle}
      </Focused>
    );
  }

  // 3. Ready
  if (voice.status === "ready")
    return (
      <div className="max-w-lg mx-auto text-center flex flex-col items-center gap-5 py-6 md:py-12">
        <span className="grid place-items-center size-14 rounded-full bg-teal/15 text-teal"><Check size={28} strokeWidth={2} /></span>
        <h1 className="t-display">Your voice is ready</h1>
        <p className="text-fg2">New videos will be narrated in your voice.</p>
        <Card className="w-full p-4 flex items-center gap-3 text-left">
          <Button variant="secondary" aria-label="Listen to your voice" onClick={() => {
            const u = new SpeechSynthesisUtterance("Let's see why this actually works. Notice how the area grows as we stretch the rectangle.");
            speechSynthesis.cancel(); speechSynthesis.speak(u);
          }}><Volume2 size={18} />Listen</Button>
          <p className="t-small text-fg2">Preview sample. The real clone plays once the voice service is connected.</p>
        </Card>
        <div className="flex gap-2 flex-wrap justify-center">
          <ButtonLink href="/">Go to library</ButtonLink>
          <Button variant="ghost" onClick={resetVoice}><RotateCcw size={18} />Re-record</Button>
        </div>
      </div>
    );

  // 2b. All clips recorded → clone
  if (!current)
    return (
      <div className="max-w-lg mx-auto text-center flex flex-col items-center gap-5 py-12">
        <h1 className="t-display">Nicely read</h1>
        <p className="text-fg2">That&apos;s all {total}. Now we&apos;ll pick your clearest clips and build your voice.</p>
        <Button disabled={cloning} onClick={async () => { setCloning(true); await cloneVoice(); setCloning(false); }}>
          {cloning ? <><Loader2 size={18} className="animate-spin" />Building your voice…</> : "Build my voice"}
        </Button>
      </div>
    );

  // 2. Prompt card + PTT
  return (
    <Focused progress={{ done, total }}>
      <span className={`t-caption uppercase ${EMOTION_COLOR[current.emotion]}`}>{current.emotion}</span>
      <p key={current.id} className="font-serif text-[24px] md:text-[28px] leading-[36px] md:leading-[40px] max-w-[60ch] text-center fade-up">{current.text}</p>
      <div className="mt-auto pt-8">
        <PTTButton mode={mode} onTake={(t) => submitClip(current.id, t.blob, t.durationMs, t.peak)} />
      </div>
      {ModeToggle}
    </Focused>
  );
}

function Focused({ progress, children }: { progress: { done: number; total: number } | null; children: React.ReactNode }) {
  return (
    <div className="max-w-2xl mx-auto min-h-[calc(100dvh-10rem)] md:min-h-[calc(100dvh-5rem)] flex flex-col">
      {progress && (
        <div className="mb-8">
          <div className="flex justify-between t-small text-fg2 mb-2">
            <span>Reading</span>
            <span className="font-mono tabular-nums">{progress.done + 1} / {progress.total}</span>
          </div>
          <div className="h-1 rounded-full bg-raised overflow-hidden" role="progressbar" aria-valuenow={progress.done} aria-valuemax={progress.total}>
            <div className="h-full bg-purple transition-[width] duration-[320ms] ease-smooth" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-2">{children}</div>
    </div>
  );
}
