"use client";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, Volume2, RotateCcw, Check, Loader2, Mic, Upload, FileAudio, ArrowLeft, Languages } from "lucide-react";
import { PresetPicker } from "@/components/PresetPicker";
import { presetById } from "@/lib/presets";
import { Button, ButtonLink, Card } from "@/components/ui";
import { PTTButton, type Take } from "@/components/PTTButton";
import { CONSENT_TEXT, VOICE_PROMPTS, cloneVoice, resetVoice, resolveNarrator, setConsent, submitClip, updateSettings, uploadVoiceFile, useCanClone, useHydrated, useStore } from "@/lib/store";

const EMOTION_COLOR: Record<string, string> = { Curious: "text-blue", Excited: "text-yellow", Calm: "text-teal", Emphatic: "text-purple", Questioning: "text-green" };
const SAMPLE = "Let's see why this actually works. Notice how the area grows as we stretch the rectangle.";

/** Everyone picks a preset narrator here; recording or uploading a cloned voice is admin-only for now. */
export default function VoicePage() {
  const hydrated = useHydrated();
  const canClone = useCanClone();
  if (!hydrated) return null;
  return canClone ? <VoiceSetup /> : <PickNarrator />;
}

function PickNarrator() {
  const narrator = resolveNarrator(useStore((s) => s.settings.narrator), false);
  const chosen = presetById(narrator);
  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-5 py-6 md:py-10">
      <div>
        <h1 className="t-display">Default narrator</h1>
        <p className="text-fg2 mt-2">The voice new videos and lessons start with. You can still pick a different narrator for any single video when you make it. Press play to hear each one; the script is written in the narrator&apos;s language automatically.</p>
      </div>
      {chosen && <p className="t-small text-fg2" role="status">Current default: <strong className="text-fg">{chosen.label}</strong> ({chosen.languageLabel})</p>}
      <PresetPicker value={narrator} onChange={(id) => updateSettings({ narrator: id })} />
      <div className="flex gap-2 flex-wrap items-center">
        <ButtonLink href="/lessons">Go to lessons</ButtonLink>
      </div>
    </div>
  );
}

function VoiceSetup() {
  const hydrated = useHydrated();
  const voice = useStore((s) => s.voice);
  const mode = useStore((s) => s.settings.pttMode);
  const [step, setStep] = useState<"intro" | "choose" | "record" | "upload" | "presets">("intro");
  const narrator = useStore((s) => s.settings.narrator ?? "clone");
  const [cloning, setCloning] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!hydrated) return null;

  const remaining = VOICE_PROMPTS.filter((p) => !voice.clipsDone.includes(p.id));
  const current = remaining[0];
  const done = voice.clipsDone.length;
  const total = VOICE_PROMPTS.length;

  const build = async () => {
    setCloning(true); setBuildError(null);
    const r = await cloneVoice();
    setCloning(false);
    if (!r.ok) setBuildError(r.reason ?? "Couldn't build your voice.");
    else if (r.previewError) setPreviewNote("Your voice is saved, but the sample couldn't be generated just now. Videos will still use your voice.");
    return r.ok;
  };

  const startOver = async () => {
    setConfirmReset(false);
    try { await resetVoice(); setStep("choose"); setBuildError(null); }
    catch (error) { setBuildError(error instanceof Error ? error.message : "Could not delete your voice."); }
  };

  const ModeToggle = (
    <button className="t-small text-fg2 hover:text-fg underline underline-offset-4 h-11" onClick={() => updateSettings({ pttMode: mode === "hold" ? "tap" : "hold" })}>
      {mode === "hold" ? "Prefer tap to start / stop?" : "Switch to hold to talk"}
    </button>
  );

  // Preset voices: no recording, no consent needed (they aren't anyone's real voice).
  if (step === "presets") {
    const chosen = presetById(narrator);
    return (
      <div className="max-w-3xl mx-auto flex flex-col gap-5 py-6 md:py-10">
        <button onClick={() => setStep(voice.status === "ready" ? "intro" : "choose")} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg h-11 self-start"><ArrowLeft size={16} />Back</button>
        <div>
          <h1 className="t-display">Pick a narrator</h1>
          <p className="text-fg2 mt-2">Ready-made voices in Hinglish, Hindi, Bengali, Gujarati, Marathi, and Indian English, tuned for teacher-style pauses and expression. Your script is written in the narrator&apos;s language automatically.</p>
        </div>
        <PresetPicker value={narrator} onChange={(id) => updateSettings({ narrator: id })} />
        <div className="flex gap-2 flex-wrap items-center">
          <ButtonLink href="/lessons">{chosen ? `Use ${chosen.label} and go to lessons` : "Back to lessons"}</ButtonLink>
          {voice.status === "ready" && narrator !== "clone" && <Button variant="ghost" onClick={() => updateSettings({ narrator: "clone" })}>Switch back to my voice</Button>}
        </div>
      </div>
    );
  }

  // 3. Ready
  if (voice.status === "ready")
    return (
      <div className="max-w-lg mx-auto text-center flex flex-col items-center gap-5 py-6 md:py-12">
        <span className="grid place-items-center size-14 rounded-full bg-teal/15 text-teal"><Check size={28} strokeWidth={2} /></span>
        <h1 className="t-display">Your voice is ready</h1>
        <p className="text-fg2">{narrator === "clone" ? <>New videos will be narrated in your voice{voice.source === "upload" ? ", cloned from the recording you uploaded" : ""}.</> : <>New videos currently use the preset narrator <strong>{presetById(narrator)?.label}</strong>. <button className="text-blue underline underline-offset-4" onClick={() => updateSettings({ narrator: "clone" })}>Use my voice instead</button></>}</p>
        <Card className="w-full p-4 flex flex-col gap-3 text-left">
          {voice.hasPreview ? (
            <>
              <p className="t-small font-medium flex items-center gap-2"><Volume2 size={16} className="text-purple" />Sample in your cloned voice</p>
              <audio controls src={`/api/voice/preview?v=${voice.previewVersion ?? voice.clipsDone.length}`} className="w-full" />
              <details className="t-small text-fg2">
                <summary className="cursor-pointer">Compare with your original recording</summary>
                <audio controls src="/api/voice/preview?ref=1" className="w-full mt-2" />
              </details>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <Button variant="secondary" aria-label="Listen to a sample" onClick={() => { const u = new SpeechSynthesisUtterance(SAMPLE); speechSynthesis.cancel(); speechSynthesis.speak(u); }}><Volume2 size={18} />Listen</Button>
              <p className="t-small text-fg2">{previewNote ?? "This is a stand-in voice. Connect the voice service (OPENROUTER_API_KEY) and rebuild to hear your clone."}</p>
            </div>
          )}
        </Card>
        <div className="flex gap-2 flex-wrap justify-center">
          <ButtonLink href="/lessons">Back to lessons</ButtonLink>
          <Button variant="secondary" onClick={() => setStep("presets")}><Languages size={18} />Preset voices</Button>
          {confirmReset ? (
            <span className="flex gap-2 items-center" role="alertdialog" aria-label="Delete your saved voice recordings and start over?">
              <span className="t-small text-fg2">Delete your recordings and start over?</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirmReset(false)}>Cancel</Button>
              <Button variant="destructive-solid" onClick={startOver}>Delete</Button>
            </span>
          ) : <Button variant="ghost" onClick={() => setConfirmReset(true)}><RotateCcw size={18} />Start over</Button>}
        </div>
        {buildError && <p role="alert" className="text-red">{buildError}</p>}
      </div>
    );

  // Upload path (also resumes here if the upload succeeded but building failed)
  if (step === "upload" || (voice.consent && voice.source === "upload"))
    return <UploadVoice onBack={() => { if (voice.source === "upload") void startOver(); else setStep("choose"); }} build={build} cloning={cloning} buildError={buildError} uploaded={voice.consent && voice.source === "upload"} />;

  // 1. Consent + method choice
  if (!voice.consent) {
    if (step === "intro")
      return (
        <div className="max-w-lg mx-auto text-center flex flex-col items-center gap-5 py-6 md:py-12">
          <span className="grid place-items-center size-14 rounded-full bg-raised text-fg2 border border-subtle"><ShieldCheck size={28} strokeWidth={1.75} /></span>
          <h1 className="t-display">Your voice, only yours</h1>
          <p className="text-fg2">We build a voice model from a short sample so your lesson videos sound like you, the voice your students know. You can delete it any time in Settings.</p>
          <ul className="text-left t-small text-fg2 flex flex-col gap-2 self-stretch bg-surface border border-subtle rounded-[10px] p-4">
            <li className="flex gap-2"><Check size={16} className="text-teal mt-0.5 shrink-0" />Find a quiet room and hold the device about a hand&apos;s width away.</li>
            <li className="flex gap-2"><Check size={16} className="text-teal mt-0.5 shrink-0" />Read naturally, with the feeling shown on each card.</li>
            <li className="flex gap-2"><Check size={16} className="text-teal mt-0.5 shrink-0" />Only clone your own voice. We ask you to confirm that first.</li>
          </ul>
          <Button className="w-full sm:w-auto" onClick={() => setStep("choose")}>I understand, continue</Button>
        </div>
      );
    if (step === "choose")
      return (
        <div className="max-w-2xl mx-auto flex flex-col gap-5 py-6 md:py-12">
          <div className="text-center">
            <h1 className="t-display">How do you want to add your voice?</h1>
            <p className="text-fg2 mt-2">Cloning only works with your own voice. Or skip recording and pick a ready-made narrator.</p>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <button onClick={() => setStep("record")} className="text-left rounded-[10px] border border-blue bg-blue/5 hover:bg-blue/10 p-5 flex flex-col gap-2 transition-colors">
              <span className="grid place-items-center size-10 rounded-full bg-raised text-fg2 border border-subtle"><Mic size={20} /></span>
              <span className="font-medium">Read sentences aloud</span>
              <span className="t-small text-fg2">Push-to-talk through {total} short prompts. About 3 minutes. Best quality.</span>
              <span className="t-caption text-blue mt-1">Recommended</span>
            </button>
            <button onClick={() => setStep("upload")} className="text-left rounded-[10px] border border-subtle bg-surface hover:bg-raised p-5 flex flex-col gap-2 transition-colors">
              <span className="grid place-items-center size-10 rounded-full bg-raised text-fg2 border border-subtle"><Upload size={20} /></span>
              <span className="font-medium">Upload a recording</span>
              <span className="t-small text-fg2">An MP3 (or WAV, M4A) of you speaking clearly for 15 to 60 seconds.</span>
            </button>
            <button onClick={() => setStep("presets")} className="text-left rounded-[10px] border border-subtle bg-surface hover:bg-raised p-5 flex flex-col gap-2 transition-colors">
              <span className="grid place-items-center size-10 rounded-full bg-raised text-fg2 border border-subtle"><Languages size={20} /></span>
              <span className="font-medium">Use a preset voice</span>
              <span className="t-small text-fg2">Hinglish, Hindi, Bengali, Gujarati, Marathi, or Indian English narrators. Nothing to record.</span>
            </button>
          </div>
        </div>
      );
    return (
      <Focused progress={null}>
        <p className="t-caption text-purple">Spoken consent</p>
        <p className="font-serif text-[24px] md:text-[28px] leading-[36px] md:leading-[40px] max-w-[60ch] text-center">&ldquo;{CONSENT_TEXT}&rdquo;</p>
        <div className="mt-auto pt-8">
          <PTTButton mode={mode} onTake={async (t: Take) => { const r = await submitClip("consent", t.blob, t.durationMs, t.peak); if (r.ok) setConsent(); return r; }} />
        </div>
        {ModeToggle}
        <button className="t-small text-fg3 hover:text-fg h-11" onClick={() => setStep("upload")}>Upload a recording instead</button>
      </Focused>
    );
  }

  // 2b. All clips recorded → clone
  if (!current)
    return (
      <div className="max-w-lg mx-auto text-center flex flex-col items-center gap-5 py-12">
        <h1 className="t-display">Nicely read</h1>
        <p className="text-fg2">That&apos;s all {total}. Now we&apos;ll clean up your clips and build your voice.</p>
        <Button disabled={cloning} onClick={build}>
          {cloning ? <><Loader2 size={18} className="animate-spin" />Building your voice…</> : buildError ? "Try again" : "Build my voice"}
        </Button>
        <p role="alert" className="t-small text-red min-h-5">{buildError}</p>
      </div>
    );

  // 2. Prompt card + PTT
  return (
    <Focused progress={{ done, total }}>
      <span className={`t-caption ${EMOTION_COLOR[current.emotion]}`}>{current.emotion}</span>
      <p key={current.id} className="font-serif text-[24px] md:text-[28px] leading-[36px] md:leading-[40px] max-w-[60ch] text-center fade-up">{current.text}</p>
      <div className="mt-auto pt-8">
        <PTTButton mode={mode} onTake={(t) => submitClip(current.id, t.blob, t.durationMs, t.peak)} />
      </div>
      {ModeToggle}
    </Focused>
  );
}

/** Upload an existing recording: pick/drop a file, listen back, attest it's your voice, then build. */
function UploadVoice({ onBack, build, cloning, buildError, uploaded }: { onBack: () => void; build: () => Promise<boolean>; cloning: boolean; buildError: string | null; uploaded: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const pick = (f: File | undefined) => {
    setErr(null);
    if (!f) return;
    if (!/\.(mp3|m4a|wav|ogg|webm|aac|flac)$/i.test(f.name) && !f.type.startsWith("audio/")) return setErr("That doesn't look like an audio file. MP3 works best.");
    if (f.size > 20 * 1024 * 1024) return setErr("That file is over 20 MB. A 15–60 second clip is plenty.");
    setFile(f); setUrl(URL.createObjectURL(f));
  };

  const go = async () => {
    if (!uploaded) {
      if (!file) return;
      setBusy(true); setErr(null);
      const r = await uploadVoiceFile(file);
      setBusy(false);
      if (!r.ok) return setErr(r.reason);
    }
    await build();
  };

  const working = busy || cloning;
  return (
    <div className="max-w-lg mx-auto flex flex-col gap-5 py-6 md:py-12">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg h-11 self-start"><ArrowLeft size={16} />Other ways to add your voice</button>
      <div>
        <h1 className="t-display">Upload a recording</h1>
        <p className="text-fg2 mt-2">15 to 60 seconds of only you talking, in a quiet room. Natural, expressive speech works best. Music or other voices will hurt the clone.</p>
      </div>

      {uploaded ? (
        <Card className="p-4 flex items-center gap-3"><Check size={20} className="text-teal shrink-0" /><p className="t-small">Recording uploaded. Build your voice to finish.</p></Card>
      ) : (
        <>
          <div
            role="button" tabIndex={0}
            onClick={() => input.current?.click()}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            className={`rounded-[10px] border-2 border-dashed p-6 flex flex-col items-center gap-2 text-center cursor-pointer transition-colors ${drag ? "border-purple bg-purple/10" : "border-subtle hover:border-fg3 bg-surface"}`}
          >
            <FileAudio size={28} className="text-purple" strokeWidth={1.75} />
            {file ? <p className="font-medium break-all">{file.name}</p> : <p className="font-medium">Drop an MP3 here, or click to choose</p>}
            <p className="t-small text-fg2">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB · click to choose another` : "MP3, WAV, M4A, OGG · up to 20 MB"}</p>
            <input ref={input} type="file" accept="audio/mpeg,audio/mp3,.mp3,audio/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          {url && <audio controls src={url} className="w-full" aria-label="Listen to your file" />}
          <label className="flex gap-3 items-start t-small cursor-pointer">
            <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} className="mt-0.5 size-5 accent-[var(--accent-purple)]" />
            <span>This is a recording of <strong>my own voice</strong>, and I agree to xplAIn creating a copy of it for my videos.</span>
          </label>
        </>
      )}

      <Button disabled={working || (!uploaded && (!file || !attest))} onClick={go}>
        {busy ? <><Loader2 size={18} className="animate-spin" />Uploading…</> : cloning ? <><Loader2 size={18} className="animate-spin" />Building your voice…</> : uploaded && buildError ? "Try again" : "Build my voice"}
      </Button>
      <p role="alert" className="t-small text-red min-h-5">{err ?? buildError}</p>
    </div>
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
          <div className="h-1 rounded-full bg-raised overflow-hidden" role="progressbar" aria-label="Sentences recorded" aria-valuemin={0} aria-valuenow={progress.done} aria-valuemax={progress.total} aria-valuetext={`${progress.done} of ${progress.total} recorded`}>
            <div className="h-full bg-purple transition-[width] duration-[320ms] ease-smooth" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-2">{children}</div>
    </div>
  );
}
