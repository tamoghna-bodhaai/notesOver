"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { RotateCcw, Trash2, X } from "lucide-react";
import { Breadcrumbs, Button, ButtonLink, Card, Chip, EmptyState, MathText, PageHeader, SineArt, useDialog, usePageTitle } from "@/components/ui";
import { canRender, createVideo, resolveNarrator, useCanClone, deleteMaterial, linkVideoToChat, requestNotifications, retryMaterial, useHydrated, useStore, videosForMaterial } from "@/lib/store";
import { inStudentApp, workspacePath } from "@/lib/workspace";
import type { Problem, Video } from "@/lib/types";
import { ProblemReview } from "@/components/ProblemReview";
import { CheckScriptSwitch } from "@/components/CheckScriptSwitch";
import { NarratorSelect } from "@/components/PresetPicker";
import { presetById } from "@/lib/presets";

export default function MaterialDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const hydrated = useHydrated();
  const material = useStore((s) => s.materials.find((m) => m.id === id));
  const allProblems = useStore((s) => s.problems);
  const problems = allProblems.filter((p) => p.materialId === id);
  const [picked, setPicked] = useState<Problem | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const keptVideos = useStore((s) => videosForMaterial(s, id).length);
  const started = useRef(false);
  usePageTitle(material?.name);

  if (!hydrated) return null;
  if (!material) return <EmptyState title="We couldn't find that material." cta={<Link className="text-blue" href={workspacePath("/library")}>Back to library</Link>} />;

  return (
    <>
      <Breadcrumbs className="mb-3" items={[{ label: "Library", href: workspacePath("/library") }, { label: material.name }]} />
      <PageHeader
        title={material.name}
        subtitle={material.status === "extracting" ? "Reading your notes…" : material.status === "failed" ? "We couldn't read this one." : `${problems.length} problem${problems.length === 1 ? "" : "s"} found. Pick one to explain.`}
        action={
          confirmDel ? (
            <div className="flex gap-2 items-center flex-wrap justify-end">
              {keptVideos > 0 && <span className="t-small text-fg2">{keptVideos === 1 ? "Its video stays" : `Its ${keptVideos} videos stay`} {inStudentApp() ? "in your account" : "in your Library"}.</span>}
              <Button variant="secondary" onClick={() => setConfirmDel(false)}>Cancel</Button>
              <Button variant="destructive-solid" onClick={() => { deleteMaterial(id); router.replace(workspacePath("/library")); }}>Delete</Button>
            </div>
          ) : (
            <Button variant="destructive" aria-label="Delete material" onClick={() => setConfirmDel(true)}><Trash2 size={18} /><span className="hidden sm:inline">Delete</span></Button>
          )
        }
      />

      {material.status === "extracting" ? (
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <SineArt className="w-56 h-20" />
          <p className="text-fg2">Finding problems, equations and diagrams…</p>
          <div className="w-full max-w-2xl grid gap-3 mt-4">
            {[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-[10px] bg-surface border border-subtle animate-pulse" />)}
          </div>
        </div>
      ) : material.status === "failed" ? (
        <EmptyState title="We couldn't find problems here" body={material.error ?? "Try a clearer photo, a PDF, or paste the text instead."} cta={<div className="flex flex-col items-center gap-2">
          <div className="flex gap-2 flex-wrap justify-center">
            <Button disabled={retrying} onClick={async () => {
              setRetrying(true); setRetryError(null);
              try { await retryMaterial(id); } catch (e) { setRetryError(e instanceof Error ? e.message : String(e)); } finally { setRetrying(false); }
            }}><RotateCcw size={18} />Try again</Button>
            <ButtonLink href={workspacePath("/explain")} variant="secondary">Upload something else</ButtonLink>
          </div>
          <p role="alert" className="t-small text-red min-h-5">{retryError}</p>
        </div>} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {problems.map((p, i) => (
            <Card key={p.id} className="p-4 md:p-5 flex flex-col gap-3 fade-up" style={{ animationDelay: `${i * 40}ms` }}>
              <h2 className="t-caption text-fg2">Problem {i + 1}</h2>
              <div className="flex flex-wrap gap-1.5">{p.tags.map((t) => <Chip key={t} label={t} />)}</div>
              <ProblemReview problem={p}>
                <Button onClick={() => setPicked(p)}>Explain this</Button>
              </ProblemReview>
            </Card>
          ))}
        </div>
      )}

      {picked && <OptionsSheet problem={picked} onClose={() => setPicked(null)} onGo={(len, style, narrator, examples) => {
        // One click, one paid job: ignore repeat clicks while the page navigates away.
        if (started.current) return;
        started.current = true;
        void requestNotifications();
        const vid = createVideo(picked.id, len, style, narrator, undefined, examples);
        linkVideoToChat(vid, picked.id);
        router.push(workspacePath(`/videos/${vid}`)); }} />}
    </>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; label: string; hint: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="t-small font-medium mb-2">{label}</legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <label key={o.v} className={`cursor-pointer rounded-[8px] border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue ${value === o.v ? "border-blue bg-blue/10" : "border-subtle bg-raised hover:border-fg3"}`}>
            <input type="radio" name={`opt-${label}`} className="sr-only" checked={value === o.v} onChange={() => onChange(o.v)} />
            <span className="block font-medium t-small">{o.label}</span>
            <span className="block t-caption text-fg2 mt-0.5">{o.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function OptionsSheet({ problem, onClose, onGo }: { problem: Problem; onClose: () => void; onGo: (l: Video["length"], s: Video["style"], n: string, examples: boolean) => void }) {
  const [length, setLength] = useState<Video["length"]>("medium");
  const [style, setStyle] = useState<Video["style"]>("intuitive");
  const [examples, setExamples] = useState<"off" | "on">("off");
  const defaultNarrator = useStore((s) => s.settings.narrator);
  const canClone = useCanClone();
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const [narrator, setNarrator] = useState(() => resolveNarrator(defaultNarrator, canClone && cloneReady));
  const [going, setGoing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, onClose);
  return (
    <div ref={ref} className="fixed inset-0 z-40 flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <button className="absolute inset-0 bg-black/60" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div className="relative w-full md:max-w-lg max-h-[92dvh] overflow-y-auto bg-surface border border-subtle rounded-t-[20px] md:rounded-[20px] p-5 md:p-6 pb-safe fade-up">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 id="sheet-title" className="t-h2">How should we explain it?</h2>
          <button onClick={onClose} className="size-11 -m-2 grid place-items-center text-fg2 hover:text-fg" aria-label="Close"><X size={20} aria-hidden /></button>
        </div>
        <div className="rounded-[8px] bg-raised p-3 mb-5 t-small"><MathText text={problem.text} previewLines={3} /></div>
        <div className="flex flex-col gap-5">
          <Segmented label="Depth" value={length} onChange={setLength} options={[
            { v: "short", label: "Quick", hint: "~2 min" },
            { v: "medium", label: "Standard", hint: "~4 min" },
            { v: "deep", label: "Deep dive", hint: "~7 min" },
          ]} />
          <Segmented label="Style" value={style} onChange={setStyle} options={[
            { v: "intuitive", label: "Intuitive", hint: "Pictures first" },
            { v: "rigorous", label: "Rigorous", hint: "Every step" },
            { v: "eli5", label: "ELI5", hint: "Simple words" },
          ]} />
          <Segmented label="Examples" value={style === "eli5" ? "on" : examples} onChange={(v) => style !== "eli5" && setExamples(v)} options={[
            { v: "off", label: "Without", hint: "Straight through" },
            { v: "on", label: "With examples", hint: style === "eli5" ? "Always on in ELI5" : "A little longer" },
          ]} />
          <NarratorSelect value={narrator} onChange={setNarrator} cloneReady={cloneReady} canClone={canClone} />
          {!inStudentApp() && <CheckScriptSwitch className="border-t border-subtle" />}
        </div>
        <RenderNote narrator={narrator} />
        <Button className="w-full mt-4 mb-2" disabled={going} onClick={() => { setGoing(true); onGo(length, style, narrator, examples === "on"); }}>{going ? "Starting…" : "Make the video"}</Button>
      </div>
    </div>
  );
}

/** Says up front whether this will be a real render or the offline preview, and why. */
function RenderNote({ narrator }: { narrator: string }) {
  const caps = useStore((s) => s.caps);
  const preset = presetById(narrator);
  if (canRender(caps, narrator)) return <p className="t-small text-fg2 mt-5">Rendered with real animations and narrated {preset ? <>by {preset.label} in {preset.languageLabel}</> : "in your voice"}. Usually 3 to 8 minutes.</p>;
  const why = !caps ? "We couldn't reach the server." : !caps.openrouter ? "OPENROUTER_API_KEY isn't set on the server." : !caps.worker ? "The isolated render worker is unavailable." : null;
  return (
    <p className="t-small text-fg2 mt-5 rounded-[8px] border border-subtle p-3">
      {why ? <>{why} You&apos;ll get an animated preview instead of a real video.</> : <>You haven&apos;t set up your voice yet, so you&apos;ll get a preview instead of a real video. <Link href="/voice" className="text-blue underline underline-offset-4">Set up your voice</Link></>}
    </p>
  );
}
