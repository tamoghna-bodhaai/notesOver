"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SparkMark } from "@/components/Logo";
import { AlertTriangle, ArrowUpRight, FileText, FileType, Image as ImageIcon, Loader2, Pause, RotateCcw } from "lucide-react";
import { useImageUrl } from "@/components/AttachmentThumb";
import { ProblemReview } from "@/components/ProblemReview";
import { MathText } from "@/components/ui";
import { Player } from "@/components/Player";
import { presetById } from "@/lib/presets";
import { liveVideo, persistIfDone, pickProblem, regenerateScene, retryTurn, STAGES, useStore } from "@/lib/store";
import type { Material, Message, Thread } from "@/lib/types";

const KIND_ICON: Record<Material["kind"], typeof FileText> = { pdf: FileType, image: ImageIcon, docx: FileText, text: FileText };

function ImageAttachment({ id, name }: { id: string; name: string }) {
  const url = useImageUrl(id);
  return (
    <Link href={`/materials/${id}`} title={name} className="flex flex-col w-[180px] rounded-[12px] bg-surface border border-subtle hover:border-fg3 overflow-hidden">
      <span className="grid place-items-center h-[120px] bg-raised text-fg3">
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImageIcon size={20} aria-hidden />}
      </span>
      <span className="t-caption truncate px-2.5 py-1.5">{name}</span>
    </Link>
  );
}

function UserBubble({ m }: { m: Message }) {
  return (
    <div className="flex flex-col items-end gap-2 fade-up">
      {!!m.attachments?.length && (
        <div className="flex flex-wrap justify-end gap-2">
          {m.attachments.map((a) => a.kind === "image"
            ? <ImageAttachment key={a.materialId} id={a.materialId} name={a.name} />
            : (() => {
            const Icon = KIND_ICON[a.kind];
            return (
              <Link key={a.materialId} href={`/materials/${a.materialId}`} className="flex items-center gap-2 h-10 pl-2 pr-3 rounded-[10px] bg-surface border border-subtle hover:border-fg3 max-w-[260px]">
                <span className="grid place-items-center size-7 rounded-[6px] bg-blue/15 text-blue shrink-0"><Icon size={15} /></span>
                <span className="t-small truncate">{a.name}</span>
              </Link>
            );
          })())}
        </div>
      )}
      {m.text && <p className="max-w-[85%] rounded-[18px] rounded-br-[6px] bg-raised px-4 py-2.5 whitespace-pre-wrap break-words">{m.text}</p>}
    </div>
  );
}

function VideoCard({ id }: { id: string }) {
  const raw = useStore((s) => s.videos.find((v) => v.id === id));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (raw?.status === "done" || raw?.status === "failed" || raw?.status === "paused") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [raw?.status]);
  const v = raw ? liveVideo(raw, now) : undefined;
  useEffect(() => { if (v) persistIfDone(v); }, [v?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <p className="t-small text-fg3">This video was deleted.</p>;

  if (v.status === "done") {
    return (
      <div className="flex flex-col gap-2 min-w-0">
        <Player compact video={v} onRegenerate={(idx, instructions) => regenerateScene(v.id, idx, instructions)} />
        <Link href={`/videos/${v.id}`} className="self-start inline-flex items-center gap-1 t-small text-fg2 hover:text-fg">{v.title} <ArrowUpRight size={14} /></Link>
      </div>
    );
  }
  if (v.stage === "review" && v.status === "running") {
    return <Link href={`/videos/${v.id}`} className="rounded-[10px] border border-blue p-4 text-blue font-medium">Review storyboard and approve render <ArrowUpRight className="inline" size={16} /></Link>;
  }
  if (v.status === "failed") {
    return (
      <Link href={`/videos/${v.id}`} className="flex items-center gap-3 rounded-[10px] border border-red/40 bg-red/5 p-4 hover:bg-red/10">
        <AlertTriangle className="text-red shrink-0" size={20} />
        <span className="min-w-0 flex-1"><span className="block font-medium">This video hit a problem</span><span className="block t-small text-fg2 truncate">{v.error || "Open it to try again."}</span></span>
        <ArrowUpRight size={16} className="text-fg3" />
      </Link>
    );
  }
  const idx = Math.max(0, STAGES.findIndex((s) => s.key === v.stage));
  const pct = Math.round(((idx + (v.stage === "animating" ? v.scenes.filter((s) => s.status === "done").length / Math.max(1, v.scenes.length) : 0.4)) / STAGES.length) * 100);
  return (
    <Link href={`/videos/${v.id}`} className="block rounded-[10px] border border-subtle bg-surface overflow-hidden hover:border-fg3 transition-colors">
      <div className="aspect-video max-h-56 w-full thumb relative grid place-items-center">
        <svg viewBox="0 0 160 90" className="absolute inset-0 w-full h-full opacity-60" aria-hidden>
          <path className="write-path" pathLength={1} d="M10 70 Q50 70 70 40 T150 15" fill="none" stroke="var(--accent-blue)" strokeWidth="1.2" />
          <line x1="10" y1="75" x2="150" y2="75" stroke="var(--border-subtle)" />
        </svg>
        {v.status === "paused"
          ? <span className="relative flex items-center gap-2 rounded-full bg-canvas/80 border border-subtle px-3 h-8 t-small text-fg2"><Pause size={13} fill="currentColor" />Paused at {STAGES[idx]?.label.toLowerCase() ?? "start"}</span>
          : <span className="relative flex items-center gap-2 rounded-full bg-canvas/80 border border-subtle px-3 h-8 t-small text-blue glow-blue"><Loader2 size={14} className="animate-spin" />{STAGES[idx]?.label ?? "Starting"}</span>}
      </div>
      <div className="p-4">
        <p className="font-medium line-clamp-1">{v.title}</p>
        <p className="t-small text-fg2 mt-0.5 truncate">{v.subStatus || "Getting started"}</p>
        <div className="mt-3 h-1 rounded-full bg-raised overflow-hidden"><div className={`h-full transition-[width] duration-500 ${v.status === "paused" ? "bg-fg3" : "bg-blue"}`} style={{ width: `${pct}%` }} /></div>
      </div>
    </Link>
  );
}

function BotTurn({ thread, m }: { thread: Thread; m: Message }) {
  const problems = useStore((s) => s.problems);
  const shown = (m.problemIds ?? []).map((id) => problems.find((p) => p.id === id)).filter(Boolean) as typeof problems;
  const narr = m.opts ? presetById(m.opts.narrator)?.label ?? "My voice" : null;
  return (
    <div className="flex gap-3 fade-up">
      <span className="grid place-items-center size-8 rounded-full bg-blue/15 text-blue shrink-0 mt-0.5"><SparkMark size={18} /></span>
      <div className="flex-1 min-w-0 flex flex-col gap-3">
        <p className={`pt-1 flex items-center gap-2 ${m.status === "failed" ? "text-red" : ""}`}>
          {m.status === "thinking" && <Loader2 size={16} className="animate-spin text-blue shrink-0" />}
          <span className="whitespace-pre-wrap">{m.text}</span>
        </p>
        {m.status === "failed" && (
          <button onClick={() => retryTurn(thread.id, m.id)} className="self-start inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] t-small font-medium bg-raised hover:bg-subtle">
            <RotateCcw size={15} />Try again
          </button>
        )}
        {m.instructions && m.status === "done" && (
          <p className="t-small text-fg2 border-l-2 border-yellow/60 pl-3">Following your note: {m.instructions}</p>
        )}

        {m.status === "pick" && (
          <div className="grid gap-2 grid-cols-1">
            {shown.map((p, i) => {
              const started = (m.videoIds?.length ?? 0) > 0;
              return (
                <div key={p.id} className="min-w-0 overflow-x-auto rounded-[10px] border border-subtle bg-surface p-4 flex flex-col gap-2">
                  <span className="t-caption text-fg3">Problem {i + 1}</span>
                  <ProblemReview problem={p}>
                  <button onClick={() => pickProblem(thread.id, m.id, p.id)} className={`mt-auto self-start inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] t-small font-medium transition-colors ${started ? "bg-raised text-fg hover:bg-subtle" : "bg-blue text-on-accent hover:brightness-110"}`}>
                    Explain this
                  </button>
                  </ProblemReview>
                </div>
              );
            })}
          </div>
        )}

        {m.status === "done" && shown.length > 0 && (
          <div className="flex flex-col gap-2">
            {shown.map((p) => <div key={p.id} className="min-w-0 overflow-x-auto rounded-[10px] bg-surface border border-subtle px-4 py-3"><MathText text={p.text} className="t-small leading-6" previewLines={3} /></div>)}
          </div>
        )}

        {!!m.videoIds?.length && (
          <div className="grid gap-3 grid-cols-1 min-w-0 md:-ml-11">
            {m.videoIds.map((id) => <VideoCard key={id} id={id} />)}
          </div>
        )}

        {m.opts && m.status !== "thinking" && m.status !== "failed" && (
          <p className="t-caption text-fg3">{({ short: "Quick", medium: "Standard", deep: "Deep dive" })[m.opts.length]} · {m.opts.style} · {narr}</p>
        )}
      </div>
    </div>
  );
}

export function ChatThread({ thread }: { thread: Thread }) {
  return (
    <div className="flex flex-col gap-8">
      {thread.messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} m={m} /> : <BotTurn key={m.id} thread={thread} m={m} />))}
    </div>
  );
}
