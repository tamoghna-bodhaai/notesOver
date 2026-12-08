"use client";
import { presetById } from "@/lib/presets";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FileText, Image as ImageIcon, FileType, Plus, Loader2, PlayCircle, Check, ChevronRight, Mic } from "lucide-react";
import { ButtonLink, Card, EmptyState, PageHeader, timeAgo } from "@/components/ui";
import { liveVideo, useStore } from "@/lib/store";
import type { Material } from "@/lib/types";

const KIND_ICON: Record<Material["kind"], typeof FileText> = { pdf: FileType, image: ImageIcon, docx: FileText, text: FileText };

export default function Library() {
  const [tab, setTab] = useState<"materials" | "videos">("materials");
  const materials = useStore((s) => s.materials);
  const videos = useStore((s) => s.videos);
  const voice = useStore((s) => s.voice.status);
  const narrator = useStore((s) => s.settings.narrator);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  return (
    <>
      <PageHeader
        title="Library"
        subtitle="Every file you've uploaded and every video made, from lessons and quick explanations."
        action={<ButtonLink href="/explain" variant="secondary" className="hidden md:inline-flex"><Plus size={18} aria-hidden />Quick explanation</ButtonLink>}
      />

      {voice !== "ready" && !presetById(narrator) && (
        <Link href="/voice" className="mb-6 flex items-center gap-3 rounded-[10px] border border-subtle bg-surface p-4 hover:bg-raised transition-colors">
          <span className="grid place-items-center size-10 rounded-full bg-raised text-fg2 border border-subtle shrink-0"><Mic size={20} strokeWidth={1.75} aria-hidden /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-medium">Choose who narrates your videos</span>
            <span className="block t-small text-fg2">Record your own voice (about 3 minutes) or pick a ready-made Hinglish, Hindi, Bengali or Indian English narrator.</span>
          </span>
          <ChevronRight className="text-fg3" size={20} aria-hidden />
        </Link>
      )}

      <div role="tablist" aria-label="Library" className="flex gap-1 border-b border-subtle mb-6"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const next = tab === "materials" ? "videos" : "materials";
          setTab(next);
          document.getElementById(`tab-${next}`)?.focus();
        }}>
        {(["materials", "videos"] as const).map((t) => (
          <button
            key={t}
            id={`tab-${t}`}
            role="tab"
            aria-selected={tab === t}
            aria-controls="library-panel"
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            className={`h-11 px-4 -mb-px border-b-2 capitalize font-medium t-small transition-colors ${tab === t ? "border-blue text-fg" : "border-transparent text-fg2 hover:text-fg"}`}
          >
            {t === "materials" ? "Uploads" : "Videos"} <span className="text-fg2 ml-1">{t === "materials" ? materials.length : videos.length}</span>
          </button>
        ))}
      </div>

      <div id="library-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === "materials" ? (
        materials.length === 0 ? (
          <EmptyState title="No uploads yet." body="Worksheets you add to a lesson or a quick explanation show up here." cta={<ButtonLink href="/lessons">Go to your lessons</ButtonLink>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {materials.map((m) => {
              const Icon = KIND_ICON[m.kind];
              return (
                <Link key={m.id} href={`/materials/${m.id}`} className="group">
                  <Card className="p-4 h-full flex gap-3 group-hover:bg-raised transition-colors">
                    <span className="grid place-items-center size-10 rounded-[8px] bg-raised text-fg2 shrink-0 group-hover:bg-surface"><Icon size={20} strokeWidth={1.75} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{m.name}</p>
                      <p className="t-small text-fg2 flex items-center gap-1.5 mt-0.5">
                        {m.status === "extracting" ? (
                          <><Loader2 size={14} className="animate-spin text-blue" /> Reading…</>
                        ) : m.status === "failed" ? (
                          <span className="text-red">Couldn&apos;t read this file</span>
                        ) : (
                          <>{m.problemIds.length} problem{m.problemIds.length === 1 ? "" : "s"} · {timeAgo(m.createdAt)}</>
                        )}
                      </p>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )
      ) : videos.length === 0 ? (
        <EmptyState title="No videos yet." body="Generate videos from a lesson, or make a quick one-off explanation." cta={<div className="flex flex-wrap justify-center gap-2"><ButtonLink href="/lessons/new">Create lesson</ButtonLink><ButtonLink href="/explain" variant="secondary">Quick explanation</ButtonLink></div>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((raw) => {
            const v = liveVideo(raw, now);
            const done = v.status === "done";
            const review = v.status === "running" && v.stage === "review";
            const label = done ? "Ready" : v.status === "failed" ? "Failed" : v.status === "paused" ? "Paused" : review ? "Needs review" : "Generating";
            return (
              <Link key={v.id} href={`/videos/${v.id}`} className="group">
                <Card className="overflow-hidden h-full group-hover:bg-raised transition-colors">
                  <div className="aspect-video thumb relative grid place-items-center">
                    <svg viewBox="0 0 160 90" className="absolute inset-0 w-full h-full opacity-70" aria-hidden>
                      <path d="M10 70 Q50 70 70 40 T150 15" fill="none" stroke="var(--accent-blue)" strokeWidth="1.5" />
                      <line x1="10" y1="75" x2="150" y2="75" stroke="var(--border-subtle)" />
                    </svg>
                    {done ? <PlayCircle className="relative text-fg" size={40} strokeWidth={1.5} />
                      : v.status === "failed" ? <span className="relative t-caption text-red">Failed</span>
                      : v.status === "paused" ? <span className="relative t-caption text-fg2">Paused</span>
                      : review ? <span className="relative t-caption text-blue">Review the storyboard</span>
                      : <span className="relative t-caption text-blue flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" />{v.subStatus || "Generating"}</span>}
                  </div>
                  <div className="p-4">
                    <p className="font-medium line-clamp-2">{v.title}</p>
                    <p className="t-small text-fg2 mt-1 flex items-center gap-1.5">
                      {done ? <><Check size={14} className="text-teal" /> Ready</> : <span className={v.status === "failed" ? "text-red" : ""}>{label}</span>} · {v.scenes.length} scenes · {timeAgo(v.createdAt)}
                    </p>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      </div>
    </>
  );
}
