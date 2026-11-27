"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Trash2, X, Sparkles } from "lucide-react";
import { Button, ButtonLink, Card, Chip, EmptyState, MathText, PageHeader, SineArt } from "@/components/ui";
import { createVideo, deleteMaterial, useHydrated, useStore } from "@/lib/store";
import type { Problem, Video } from "@/lib/types";

export default function MaterialDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const hydrated = useHydrated();
  const material = useStore((s) => s.materials.find((m) => m.id === id));
  const allProblems = useStore((s) => s.problems);
  const problems = allProblems.filter((p) => p.materialId === id);
  const [picked, setPicked] = useState<Problem | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  if (!hydrated) return null;
  if (!material) return <EmptyState title="We couldn't find that material." cta={<Link className="text-blue" href="/">Back to library</Link>} />;

  return (
    <>
      <Link href="/" className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg mb-4 h-11 -mt-3"><ArrowLeft size={16} />Library</Link>
      <PageHeader
        title={material.name}
        subtitle={material.status === "extracting" ? "Reading your notes…" : material.status === "failed" ? "We couldn't read this one." : `${problems.length} problem${problems.length === 1 ? "" : "s"} found. Pick one to explain.`}
        action={
          confirmDel ? (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setConfirmDel(false)}>Cancel</Button>
              <Button variant="destructive-solid" onClick={() => { deleteMaterial(id); router.replace("/"); }}>Delete</Button>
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
            {[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-[14px] bg-surface border border-subtle animate-pulse" />)}
          </div>
        </div>
      ) : material.status === "failed" ? (
        <EmptyState title="We couldn't find problems here" body={material.error ?? "Try a clearer photo, a PDF, or paste the text instead."} cta={<ButtonLink href="/upload">Try another upload</ButtonLink>} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {problems.map((p, i) => (
            <Card key={p.id} className="p-4 md:p-5 flex flex-col gap-3 fade-up" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-center gap-2 t-caption text-fg3">Problem {i + 1}</div>
              <MathText text={p.text} className="line-clamp-3 leading-7" />
              {p.answer && <p className="t-small text-fg2">Given answer: <MathText text={p.answer} /></p>}
              <div className="flex flex-wrap gap-1.5">{p.tags.map((t) => <Chip key={t} label={t} />)}</div>
              <div className="mt-auto pt-1">
                <Button onClick={() => setPicked(p)} className="w-full sm:w-auto"><Sparkles size={18} />Explain this</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {picked && <OptionsSheet problem={picked} onClose={() => setPicked(null)} onGo={(len, style) => router.push(`/videos/${createVideo(picked.id, len, style)}`)} />}
    </>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; label: string; hint: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="t-small font-medium mb-2">{label}</legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <label key={o.v} className={`cursor-pointer rounded-[8px] border p-3 transition-colors ${value === o.v ? "border-blue bg-blue/10" : "border-subtle bg-raised hover:border-fg3"}`}>
            <input type="radio" className="sr-only" checked={value === o.v} onChange={() => onChange(o.v)} />
            <span className="block font-medium t-small">{o.label}</span>
            <span className="block t-caption text-fg2 mt-0.5">{o.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function OptionsSheet({ problem, onClose, onGo }: { problem: Problem; onClose: () => void; onGo: (l: Video["length"], s: Video["style"]) => void }) {
  const [length, setLength] = useState<Video["length"]>("medium");
  const [style, setStyle] = useState<Video["style"]>("intuitive");
  return (
    <div className="fixed inset-0 z-40 flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <button className="absolute inset-0 bg-black/60" aria-label="Close" onClick={onClose} />
      <div className="relative w-full md:max-w-lg bg-surface border border-subtle rounded-t-[20px] md:rounded-[20px] p-5 md:p-6 pb-safe fade-up">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 id="sheet-title" className="t-h2">How should we explain it?</h2>
          <button onClick={onClose} className="size-11 -m-2 grid place-items-center text-fg2 hover:text-fg" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="rounded-[8px] bg-raised p-3 mb-5 t-small"><MathText text={problem.text} className="line-clamp-3" /></div>
        <div className="flex flex-col gap-5">
          <Segmented label="Length" value={length} onChange={setLength} options={[
            { v: "short", label: "Short", hint: "~2 min" },
            { v: "medium", label: "Medium", hint: "~4 min" },
            { v: "deep", label: "Deep", hint: "~7 min" },
          ]} />
          <Segmented label="Style" value={style} onChange={setStyle} options={[
            { v: "intuitive", label: "Intuitive", hint: "Pictures first" },
            { v: "rigorous", label: "Rigorous", hint: "Every step" },
          ]} />
        </div>
        <Button className="w-full mt-6 mb-2" onClick={() => onGo(length, style)}>Make the video</Button>
      </div>
    </div>
  );
}
