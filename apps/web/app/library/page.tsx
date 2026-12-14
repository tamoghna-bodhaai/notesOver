"use client";
import { presetById } from "@/lib/presets";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FileText, Image as ImageIcon, FileType, Plus, Loader2, PlayCircle, Check, ChevronRight, Mic, Search, X, Video as VideoIcon } from "lucide-react";
import { ButtonLink, Card, EmptyState, MathText, PageHeader } from "@/components/ui";
import { liveVideo, useCanClone, useStore } from "@/lib/store";
import { isStudentPath, studentPath, workspacePath } from "@/lib/workspace";
import { useImageUrl } from "@/components/AttachmentThumb";
import type { Material, Video } from "@/lib/types";

const KIND_ICON: Record<Material["kind"], typeof FileText> = { pdf: FileType, image: ImageIcon, docx: FileText, text: FileText };
const KIND_LABEL: Record<Material["kind"], string> = { pdf: "PDF", image: "Image", docx: "Word", text: "Text" };

/** Upload names that say nothing about what's inside ("image.png", "Screenshot from 2026-…"). */
const GENERIC_NAME = /^(image|img|photo|scan|untitled|pasted notes|screenshot)[\s_\-().\d:a-z]*$|^screenshot/i;

type Tab = "materials" | "videos";
type UploadFilter = "all" | "attention";
type VideoFilter = "all" | "ready" | "progress" | "attention";

/* ---------------- Date grouping ---------------- */

function dayStart(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function groupLabel(t: number, now: number) {
  const today = dayStart(now);
  const day = 86_400_000;
  if (t >= today) return "Today";
  if (t >= today - day) return "Yesterday";
  if (t >= today - 6 * day) return "Earlier this week";
  const d = new Date(t), n = new Date(now);
  if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth()) return "Earlier this month";
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function groupByDate<T extends { createdAt: number }>(items: T[], now: number) {
  const groups: { label: string; items: T[] }[] = [];
  for (const it of [...items].sort((a, b) => b.createdAt - a.createdAt)) {
    const label = groupLabel(it.createdAt, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(it);
    else groups.push({ label, items: [it] });
  }
  return groups;
}

function when(t: number, now: number) {
  const s = Math.round((now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  const d = new Date(t);
  if (t >= dayStart(now) - 86_400_000) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** First readable line of a problem, without tables or headings, for a one-line title. */
function previewLine(text: string) {
  const line = text.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("|") && !/^#+\s*$/.test(l));
  return (line ?? "").replace(/^#+\s*/, "").replace(/^\*\*(Q(uestion)?\s*\d*[.:)]?)\*\*\s*/i, "").replace(/^(Q(uestion)?\s*\d+[.:)]|\d+[.)])\s*/i, "").replace(/\\(d|t)frac/g, "\\frac").replace(/\$\$/g, "$");
}

const isGenericName = (name: string) => GENERIC_NAME.test(name.replace(/\.\w+$/, ""));

/** A video's source upload, named only when the name says something ("Chapter 1 worksheet.pdf", not "image.png"). */
function sourceLabel(m?: Material) {
  if (!m) return null;
  return m.studyText || (isGenericName(m.name) ? null : m.name);
}

/* ---------------- Small pieces ---------------- */

function ImageTile({ id }: { id: string }) {
  const url = useImageUrl(id);
  return (
    <span className="grid place-items-center size-12 rounded-[8px] bg-raised text-fg2 shrink-0 overflow-hidden border border-subtle">
      {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImageIcon size={20} strokeWidth={1.75} />}
    </span>
  );
}

function FilterChips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: string; count: number; tone?: "red" }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            disabled={o.count === 0 && !on && o.id !== "all"}
            className={`h-9 md:h-8 px-3 rounded-full border t-small font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 ${on ? "bg-fg text-canvas border-fg" : "bg-surface border-subtle text-fg2 hover:text-fg hover:bg-raised"}`}
          >
            {o.label}
            <span className={on ? "opacity-70" : o.tone === "red" && o.count ? "text-red" : "text-fg3"}>{o.count}</span>
          </button>
        );
      })}
    </div>
  );
}

function Section({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  return (
    <section className="mb-8 last:mb-0">
      <h2 className="t-caption uppercase tracking-wide text-fg3 mb-2.5 flex items-center gap-2">
        {label}<span className="text-fg3/70 normal-case tracking-normal">· {count}</span>
      </h2>
      {children}
    </section>
  );
}

/* ---------------- Page ---------------- */

/** Shared by both apps: students get it at /s/library, without the lesson builder and voice links. */
export default function Library() {
  const student = isStudentPath(usePathname());
  const explain = student ? studentPath("/explain") : "/explain";
  const [tab, setTab] = useState<Tab>("materials");
  const [query, setQuery] = useState("");
  const [uploadFilter, setUploadFilter] = useState<UploadFilter>("all");
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("all");
  const materials = useStore((s) => s.materials);
  const problems = useStore((s) => s.problems);
  const videos = useStore((s) => s.videos);
  const voice = useStore((s) => s.voice.status);
  const narrator = useStore((s) => s.settings.narrator);
  const canClone = useCanClone();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // Restore the last tab (per-viewer convenience).
  useEffect(() => {
    try { const t = localStorage.getItem("library:tab"); if (t === "videos" || t === "materials") setTab(t); else if (student) setTab("videos"); } catch {}
  }, [student]);
  const pickTab = (t: Tab) => { setTab(t); try { localStorage.setItem("library:tab", t); } catch {} };

  const problemById = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const materialById = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const videoCountByMaterial = useMemo(() => {
    const out = new Map<string, number>();
    for (const v of videos) {
      const mid = problemById.get(v.problemId)?.materialId;
      if (mid) out.set(mid, (out.get(mid) ?? 0) + 1);
    }
    return out;
  }, [videos, problemById]);

  /** What an upload is about: its topic, the first question in it, or its filename. */
  const uploadTitle = (m: Material): { text: string; math: boolean } => {
    if (m.studyText) return { text: m.studyText, math: false };
    if (!isGenericName(m.name) || !m.problemIds.length) return { text: m.name, math: false };
    const first = problemById.get(m.problemIds[0]);
    const line = first ? previewLine(first.text) : "";
    return line ? { text: line, math: true } : { text: m.name, math: false };
  };

  const q = query.trim().toLowerCase();
  const matchesMaterial = (m: Material) =>
    !q || m.name.toLowerCase().includes(q) || (m.studyText ?? "").toLowerCase().includes(q) ||
    m.problemIds.some((id) => problemById.get(id)?.text.toLowerCase().includes(q));
  const matchesVideo = (v: Video) =>
    !q || v.title.toLowerCase().includes(q) || (problemById.get(v.problemId)?.text.toLowerCase().includes(q) ?? false);

  const liveVideos = useMemo(() => videos.map((v) => liveVideo(v, now)), [videos, now]);
  const videoBucket = (v: Video): Exclude<VideoFilter, "all"> =>
    v.status === "done" ? "ready" : v.status === "failed" || v.status === "paused" || (v.status === "running" && v.stage === "review") ? "attention" : "progress";

  const searchedMaterials = materials.filter(matchesMaterial);
  const searchedVideos = liveVideos.filter(matchesVideo);
  const failedUploads = searchedMaterials.filter((m) => m.status === "failed").length;
  const videoCounts = { all: searchedVideos.length, ready: 0, progress: 0, attention: 0 };
  for (const v of searchedVideos) videoCounts[videoBucket(v)]++;

  const shownMaterials = uploadFilter === "attention" ? searchedMaterials.filter((m) => m.status === "failed") : searchedMaterials;
  const shownVideos = videoFilter === "all" ? searchedVideos : searchedVideos.filter((v) => videoBucket(v) === videoFilter);
  const materialGroups = groupByDate(shownMaterials, now);
  const videoGroups = groupByDate(shownVideos, now);

  const total = tab === "materials" ? materials.length : videos.length;
  const noResults = (
    <div className="py-16 text-center">
      <p className="font-medium">Nothing matches{q ? <> &ldquo;{query.trim()}&rdquo;</> : " this filter"}.</p>
      <button onClick={() => { setQuery(""); setUploadFilter("all"); setVideoFilter("all"); }} className="mt-2 t-small text-blue hover:underline">Clear search and filters</button>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Library"
        subtitle={student ? "Every video made for you and every file you've uploaded." : "Every file you've uploaded and every video made, from lessons and quick explanations."}
        action={<ButtonLink href={explain} variant="secondary" className="hidden md:inline-flex"><Plus size={18} aria-hidden />Quick explanation</ButtonLink>}
      />

      {!student && voice !== "ready" && !presetById(narrator) && (
        <Link href="/voice" className="mb-6 flex items-center gap-3 rounded-[10px] border border-subtle bg-surface p-4 hover:bg-raised transition-colors">
          <span className="grid place-items-center size-10 rounded-full bg-raised text-fg2 border border-subtle shrink-0"><Mic size={20} strokeWidth={1.75} aria-hidden /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-medium">Choose who narrates your videos</span>
            <span className="block t-small text-fg2">{canClone ? "Record your own voice (about 3 minutes) or pick" : "Pick"} a ready-made Hinglish, Hindi, Bengali, Gujarati, Marathi, or Indian English narrator.</span>
          </span>
          <ChevronRight className="text-fg3" size={20} aria-hidden />
        </Link>
      )}

      <div role="tablist" aria-label="Library" className="flex gap-1 border-b border-subtle mb-5"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const next = tab === "materials" ? "videos" : "materials";
          pickTab(next);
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
            onClick={() => pickTab(t)}
            className={`h-11 px-4 -mb-px border-b-2 font-medium t-small transition-colors ${tab === t ? "border-blue text-fg" : "border-transparent text-fg2 hover:text-fg"}`}
          >
            {t === "materials" ? "Uploads" : "Videos"} <span className="text-fg2 ml-1">{t === "materials" ? materials.length : videos.length}</span>
          </button>
        ))}
      </div>

      {total > 0 && (
        <div className="flex flex-col md:flex-row md:items-center gap-3 mb-6">
          <label className="relative flex-1 md:max-w-sm">
            <span className="sr-only">Search {tab === "materials" ? "uploads" : "videos"}</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg3 pointer-events-none" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === "materials" ? "Search files and questions" : "Search videos"}
              className="w-full h-11 md:h-9 pl-9 pr-9 rounded-full border border-subtle bg-surface t-small placeholder:text-fg3 focus:outline-none focus:border-blue [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 grid place-items-center size-8 rounded-full text-fg3 hover:text-fg"><X size={16} /></button>
            )}
          </label>
          {tab === "materials" ? (
            <FilterChips label="Filter uploads" value={uploadFilter} onChange={setUploadFilter} options={[
              { id: "all", label: "All", count: searchedMaterials.length },
              { id: "attention", label: "Couldn't read", count: failedUploads, tone: "red" },
            ]} />
          ) : (
            <FilterChips label="Filter videos" value={videoFilter} onChange={setVideoFilter} options={[
              { id: "all", label: "All", count: videoCounts.all },
              { id: "ready", label: "Ready", count: videoCounts.ready },
              { id: "progress", label: "In progress", count: videoCounts.progress },
              { id: "attention", label: "Needs attention", count: videoCounts.attention, tone: "red" },
            ]} />
          )}
        </div>
      )}

      <div id="library-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === "materials" ? (
        materials.length === 0 ? (
          <EmptyState title="No uploads yet." body={student ? "Photos and files you add to a question show up here." : "Worksheets you add to a lesson or a quick explanation show up here."} cta={student ? <ButtonLink href={explain} variant="secondary">Ask a question</ButtonLink> : <ButtonLink href="/lessons">Go to your lessons</ButtonLink>} />
        ) : materialGroups.length === 0 ? noResults : (
          materialGroups.map((g) => (
            <Section key={g.label} label={g.label} count={g.items.length}>
              <Card className="divide-y divide-subtle overflow-hidden p-0">
                {g.items.map((m) => (
                  <UploadRow key={m.id} m={m} title={uploadTitle(m)} videos={videoCountByMaterial.get(m.id) ?? 0} now={now} />
                ))}
              </Card>
            </Section>
          ))
        )
      ) : videos.length === 0 ? (
        <EmptyState title="No videos yet." body={student ? "Ask a question and the video made for it is saved here." : "Generate videos from a lesson, or make a quick one-off explanation."} cta={student ? <ButtonLink href={explain} variant="secondary">Ask a question</ButtonLink> : <div className="flex flex-wrap justify-center gap-2"><ButtonLink href="/lessons/new">Create lesson</ButtonLink><ButtonLink href="/explain" variant="secondary">Quick explanation</ButtonLink></div>} />
      ) : videoGroups.length === 0 ? noResults : (
        videoGroups.map((g) => (
          <Section key={g.label} label={g.label} count={g.items.length}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map((v) => (
                <VideoCard key={v.id} v={v} source={sourceLabel(materialById.get(problemById.get(v.problemId)?.materialId ?? ""))} now={now} />
              ))}
            </div>
          </Section>
        ))
      )}
      </div>
    </>
  );
}

/* ---------------- Rows & cards ---------------- */

function UploadRow({ m, title, videos, now }: { m: Material; title: { text: string; math: boolean }; videos: number; now: number }) {
  const Icon = KIND_ICON[m.kind];
  const showName = title.text !== m.name;
  return (
    <Link href={workspacePath(`/materials/${m.id}`)} className="group flex items-center gap-3 px-4 py-3 hover:bg-raised transition-colors">
      {m.kind === "image" ? <ImageTile id={m.id} /> : (
        <span className="grid place-items-center size-12 rounded-[8px] bg-raised text-fg2 shrink-0 border border-subtle"><Icon size={20} strokeWidth={1.75} /></span>
      )}
      <div className="min-w-0 flex-1">
        {title.math
          ? <MathText text={title.text} className="block font-medium truncate [&_.katex]:text-[1em]" />
          : <p className="font-medium truncate">{title.text}</p>}
        <p className="t-small text-fg2 flex items-center gap-1.5 mt-0.5 min-w-0">
          {m.status === "extracting" ? (
            <><Loader2 size={14} className="animate-spin text-blue shrink-0" /> Reading…</>
          ) : m.status === "failed" ? (
            <span className="text-red">Couldn&apos;t read this file</span>
          ) : (
            <span className="shrink-0">{m.problemIds.length} question{m.problemIds.length === 1 ? "" : "s"}</span>
          )}
          {videos > 0 && <><span aria-hidden className="text-fg3">·</span><span className="inline-flex items-center gap-1 shrink-0"><VideoIcon size={13} aria-hidden />{videos} video{videos === 1 ? "" : "s"}</span></>}
          {showName && <><span aria-hidden className="text-fg3">·</span><span className="truncate text-fg3">{m.name}</span></>}
        </p>
      </div>
      <span className="hidden sm:block t-caption text-fg3 shrink-0 text-right">
        <span className="block">{when(m.createdAt, now)}</span>
        <span className="block font-normal">{m.pasted ? "Pasted" : KIND_LABEL[m.kind]}</span>
      </span>
      <ChevronRight size={18} className="text-fg3 shrink-0 group-hover:text-fg2" aria-hidden />
    </Link>
  );
}

function VideoCard({ v, source, now }: { v: Video; source?: string | null; now: number }) {
  const done = v.status === "done";
  const review = v.status === "running" && v.stage === "review";
  const label = done ? "Ready" : v.status === "failed" ? "Failed" : v.status === "paused" ? "Paused" : review ? "Needs review" : "Generating";
  return (
    <Link href={workspacePath(`/videos/${v.id}`)} className="group">
      <Card className="overflow-hidden h-full group-hover:bg-raised transition-colors">
        <div className="aspect-video thumb relative grid place-items-center">
          {done && v.url ? (
            <video src={`${v.url}#t=2`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden className="absolute inset-0 w-full h-full object-cover bg-black pointer-events-none" />
          ) : (
            <svg viewBox="0 0 160 90" className="absolute inset-0 w-full h-full opacity-70" aria-hidden>
              <path d="M10 70 Q50 70 70 40 T150 15" fill="none" stroke="var(--accent-blue)" strokeWidth="1.5" />
              <line x1="10" y1="75" x2="150" y2="75" stroke="var(--border-subtle)" />
            </svg>
          )}
          {done ? (v.url
            ? <span className="relative grid place-items-center size-12 rounded-full bg-black/45 text-white backdrop-blur-sm transition-transform group-hover:scale-110"><PlayCircle size={40} strokeWidth={1.5} /></span>
            : <PlayCircle className="relative text-fg" size={40} strokeWidth={1.5} />)
            : v.status === "failed" ? <span className="relative t-caption text-red">Failed</span>
            : v.status === "paused" ? <span className="relative t-caption text-fg2">Paused</span>
            : review ? <span className="relative t-caption text-blue">Review the storyboard</span>
            : <span className="relative t-caption text-blue flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" />{v.subStatus || "Generating"}</span>}
        </div>
        <div className="p-4">
          <p className="font-medium line-clamp-2">{v.title}</p>
          <p className="t-small text-fg2 mt-1 flex items-center gap-1.5">
            {done ? <><Check size={14} className="text-teal" /> Ready</> : <span className={v.status === "failed" ? "text-red" : ""}>{label}</span>} · {v.scenes.length} scenes · {when(v.createdAt, now)}
          </p>
          {source && <p className="t-caption font-normal text-fg3 mt-1 truncate">From {source}</p>}
        </div>
      </Card>
    </Link>
  );
}

