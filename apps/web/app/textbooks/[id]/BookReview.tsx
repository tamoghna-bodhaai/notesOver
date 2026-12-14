"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Columns2, Flag, ImageIcon, List, Search, X } from "lucide-react";
import { Button, Card, MathText } from "@/components/ui";
import { pageLabel, type BookFigure, type CorpusDetail, type CorpusSection } from "@/lib/corpus";
import { checkSection, kinds, matchesSection, paragraphs } from "@/lib/bookReview";
import { corpusApi } from "@/lib/corpusClient";
import { SourcePane } from "./SourcePane";

type Review = Awaited<ReturnType<typeof corpusApi.review>>;
type Progress = { selected?: string; offset?: number; marks: Record<string, "Reviewed" | "Flagged"> };

export function BookReview({ corpus }: { corpus: CorpusDetail }) {
  const [data, setData] = useState<Review>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const version = corpus.sections.map(s => s.id).join(",");
  useEffect(() => {
    let active = true;
    setError(false);
    corpusApi.review(corpus.id).then(r => { if (active) setData(r); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [corpus.id, version, retry]);
  if (error) return <Card className="p-6"><span role="alert">Could not load the book. </span><Button onClick={() => setRetry(retry + 1)}>Retry</Button></Card>;
  if (!data) return <p role="status">Loading sections…</p>;
  return <Reader corpus={corpus} data={data} />;
}

function Reader({ corpus, data }: { corpus: CorpusDetail; data: Review }) {
  const key = "book-review:" + data.viewer + ":" + corpus.id;
  const [progress, setProgress] = useState<Progress>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved?.marks) return saved;
    } catch { /* Browser storage is optional. */ }
    return { marks: {} };
  });
  const [temporary, setTemporary] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [compare, setCompare] = useState(false);
  const [raw, setRaw] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const outline = useRef<HTMLDivElement>(null);
  const offset = useRef(progress.offset || 0);
  const initial = useRef(progress.selected);
  const { sections, files } = corpus;
  const { texts } = data;
  const issues = useMemo(() => new Map(sections.map(s => [s.id, checkSection(s, texts[s.id] ?? "")])), [sections, texts]);
  const needsCheck = (s: CorpusSection) => !progress.marks[s.id] && !!issues.get(s.id)?.length;
  const filtered = sections.filter(s =>
    (!kind || (kind === "pictures" ? s.figureCount : s.kind === kind)) &&
    (!status || (status === "Check" ? needsCheck(s) : (progress.marks[s.id] || "Unreviewed") === status)) &&
    matchesSection(s, texts[s.id] || "", query));
  const section = filtered.find(s => s.id === progress.selected) ?? filtered[0];
  const file = files.find(f => f.id === section?.fileId);
  const index = filtered.indexOf(section);
  const reviewed = sections.filter(s => progress.marks[s.id] === "Reviewed").length;
  const flagged = sections.filter(s => progress.marks[s.id] === "Flagged").length;
  const checks = sections.filter(needsCheck).length;
  const mark = section && progress.marks[section.id];
  const topic = section && section.kind !== "summary" && sections.slice(0, sections.indexOf(section)).reverse().find(s => s.fileId === section.fileId && /^\d+(\.\d+)+\s/.test(s.heading));
  const reset = () => { setQuery(""); setKind(""); setStatus(""); };
  const choose = (s: CorpusSection) => {
    dialog.current?.close();
    setProgress(p => ({ ...p, selected: s.id }));
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  const toggle = (value: "Flagged" | "Reviewed") => {
    const marks = { ...progress.marks };
    if (mark === value) delete marks[section.id];
    else marks[section.id] = value;
    const advance = value === "Reviewed" && mark !== value && !!filtered[index + 1];
    setProgress({ marks, selected: (advance && filtered[index + 1] || section).id });
    if (advance) requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    const el = reader.current;
    if (el) el.scrollTop = initial.current === section?.id ? offset.current : 0;
    // Restore only on first mount, including the development StrictMode effect replay.
    if (initial.current !== section?.id) offset.current = 0;
    setRaw(false);
  }, [section?.id]);
  useEffect(() => {
    const list = outline.current;
    const row = list?.querySelector<HTMLButtonElement>('[aria-current="true"]');
    if (list && row) {
      const delta = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (delta < 0 || delta + row.offsetHeight > list.clientHeight) list.scrollTop += delta - list.clientHeight / 3;
    }
  }, [section?.id, drawer]);
  useEffect(() => {
    const el = reader.current;
    function save() {
      try {
        localStorage.setItem(key, JSON.stringify({ marks: progress.marks, selected: section?.id ?? progress.selected, offset: el?.scrollTop || 0 }));
      } catch { setTemporary(true); }
    }
    save();
    window.addEventListener("pagehide", save);
    return () => { save(); window.removeEventListener("pagehide", save); };
  }, [key, progress, section?.id]);
  const field = "min-w-0 w-full rounded-xl border border-subtle bg-surface px-2 h-10 t-small";
  const contents = <div className="flex h-full min-h-0 flex-col">
    <div className="grid gap-3 border-b border-subtle p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="t-h2 flex items-center gap-2"><BookOpen size={18} className="text-blue"/>Contents</h2>
        {drawer ? <Button variant="ghost" aria-label="Close contents" onClick={() => dialog.current?.close()}><X size={18}/></Button> :
          <span role="status" className="t-caption text-fg2">{filtered.length} sections</span>}
      </div>
      <label className="relative">
        <Search size={16} className="absolute left-3 top-3 text-fg3" aria-hidden/>
        <input type="search" className={field + " pl-9!"} aria-label="Search book by text or page" placeholder="Search text or page 21" value={query} onChange={e => setQuery(e.target.value)}/>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Content type" className={field} value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(kinds).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          <option value="pictures">Has figures</option>
        </select>
        <select aria-label="Review status" className={field} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option><option>Unreviewed</option><option>Reviewed</option><option>Flagged</option><option value="Check">Needs a check</option>
        </select>
      </div>
      {(query || kind || status) && <button className="t-small text-blue text-left underline" onClick={reset}>Clear filters</button>}
    </div>
    <div ref={outline} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      {!section && <p className="p-3 t-small">No matching sections</p>}
      {files.map(f => {
        const rows = filtered.filter(s => s.fileId === f.id);
        if (!rows.length) return null;
        const first = sections.find(s => s.fileId === f.id)!;
        const chapter = /^(chapter\b|unit\b|\d+\s)/i.test(first.heading) ? first.heading : f.name;
        return <details key={f.id} open={!!query || !!kind || !!status || f.id === file?.id} className="group my-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 rounded-xl px-2 py-3 t-small font-semibold hover:bg-raised">
            <ChevronRight size={16} className="mt-0.5 shrink-0 group-open:rotate-90"/>
            <span className="flex-1 wrap-anywhere">{chapter}</span><span className="t-caption text-fg2">{rows.length}</span>
          </summary>
          {rows.map(s => {
            const active = section.id === s.id;
            const label = s.heading === chapter ? "Overview" : s.heading;
            const Icon = progress.marks[s.id] === "Flagged" ? Flag : progress.marks[s.id] === "Reviewed" ? CheckCircle2 : needsCheck(s) ? AlertTriangle : null;
            return <button key={s.id} aria-current={active} onClick={() => choose(s)}
              className={"flex w-full items-center gap-1.5 rounded-xl py-2 pr-2 min-h-11 text-left t-small " +
                (active ? "bg-chip text-on-chip font-semibold " : "hover:bg-raised ") +
                (/^\d+(\.\d+)+\s/.test(s.heading) ? "pl-4 font-medium" : "pl-8")}>
              <span className="flex-1 wrap-anywhere">{label}</span>
              {!!s.figureCount && <ImageIcon size={14} aria-label="Has figures"/>}
              {Icon && <Icon size={15} aria-label={progress.marks[s.id] || "Needs a check"}/>}
              <span className="shrink-0 t-caption">{pageLabel(s)}</span>
            </button>;
          })}
        </details>;
      })}
    </div>
  </div>;
  return <div className="@container">
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 t-small text-fg2">
      <span role="status" className="inline-flex items-center gap-2"><progress className="w-20 h-2 accent-blue" aria-label="Review progress" max={sections.length} value={reviewed}/>{reviewed} of {sections.length} reviewed</span>
      <button aria-pressed={status === "Flagged"} className="inline-flex min-h-8 items-center gap-1.5 hover:underline aria-pressed:underline" onClick={() => setStatus(status === "Flagged" ? "" : "Flagged")}><Flag size={15}/>{flagged} flagged</button>
      {!!checks && <button aria-pressed={status === "Check"} className="inline-flex min-h-8 items-center gap-1.5 text-yellow hover:underline aria-pressed:underline" onClick={() => setStatus(status === "Check" ? "" : "Check")}><AlertTriangle size={15}/>{checks} to check</button>}
      <span className="ml-auto t-caption">{temporary ? "Progress cannot be saved" : "Progress saved in this browser"}</span>
    </div>
    <Card className={"grid h-[max(560px,calc(100dvh-255px))] grid-rows-[minmax(0,1fr)] overflow-hidden " + (compare ? "@min-[1220px]:grid-cols-[300px_minmax(0,1fr)]" : "@min-[760px]:grid-cols-[clamp(275px,26%,350px)_minmax(0,1fr)]")}>
      <aside className={"min-h-0 border-r border-subtle hidden " + (compare ? "@min-[1220px]:block" : "@min-[760px]:block")}>{!drawer && contents}</aside>
      <dialog aria-label="Book contents" ref={dialog} onClose={() => setDrawer(false)} className="m-auto h-[90dvh] w-[min(94vw,400px)] rounded-[20px] bg-surface text-fg backdrop:bg-black/40">{drawer && contents}</dialog>
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-subtle px-3 py-2">
          <Button variant="ghost" className={compare ? "@min-[1220px]:hidden" : "@min-[760px]:hidden"} onClick={() => { setDrawer(true); dialog.current?.showModal(); }}><List size={17}/>Contents</Button>
          {file && <span className="hidden min-w-0 flex-1 truncate pl-2 t-small text-fg2 @min-[760px]:block">{file.name} · Section {index + 1} of {filtered.length}</span>}
          {section && <>
            <Button variant="ghost" className={compare ? "@max-[820px]:hidden" : ""} aria-pressed={raw} onClick={() => setRaw(!raw)}>{raw ? "Formatted" : "Raw text"}</Button>
            {corpus.mine && <Button variant="secondary" aria-pressed={compare} onClick={() => setCompare(!compare)}><Columns2 size={16}/>{compare ? "Extracted only" : <><span className="@max-[820px]:hidden">Compare</span><span className="@min-[820px]:hidden">Original</span></>}</Button>}
          </>}
        </div>
        {!section || !file ? <div className="m-auto p-6 text-center"><p className="mb-4">No sections match these filters.</p><Button onClick={reset}>Show all sections</Button></div> :
          <>
            <div className={"grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] " + (compare ? "@min-[820px]:grid-cols-2" : "")}>
              <div ref={reader} tabIndex={0} role="region" aria-label="Extracted content" className={"min-w-0 overflow-auto " + (compare ? "@max-[820px]:hidden" : "")}>
                <article className="mx-auto max-w-[82ch] px-5 py-6 @min-[760px]:px-8">
                  <div className="mb-3 flex flex-wrap items-center gap-2 t-small text-fg2">
                    <span className="rounded-full bg-chip px-3 py-1 font-medium text-on-chip">{kinds[section.kind]}</span>
                    {pageLabel(section)} {mark && <span>· {mark}</span>}
                  </div>
                  {topic && !/^\d+(\.\d+)+\s/.test(section.heading) && <p className="mb-1 t-small text-fg2">{topic.heading}</p>}
                  <h2 tabIndex={-1} ref={title} aria-live="polite" className="mb-5 text-2xl font-semibold tracking-tight wrap-anywhere">{section.heading}</h2>
                  {needsCheck(section) && <p className="mb-5 flex items-center gap-2 rounded-xl bg-yellow/10 p-3 t-small text-yellow"><AlertTriangle size={17} className="shrink-0"/>{issues.get(section.id)?.join(" · ")}</p>}
                  <Transcript section={section} text={texts[section.id]} raw={raw}/>
                  {!!section.figureCount && <Figures key={section.id} id={corpus.id} section={section}/>}
                </article>
              </div>
              {compare && corpus.mine && <SourcePane key={file.id} id={corpus.id} file={file} start={section.pageStart}/>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle p-3 @max-[460px]:[&_button]:px-2">
              <div className="flex gap-1">
                <Button variant="ghost" aria-label="Previous section" disabled={!index} onClick={() => choose(filtered[index - 1])}><ChevronLeft size={17}/></Button>
                <Button variant="ghost" aria-label="Next section" disabled={index === filtered.length - 1} onClick={() => choose(filtered[index + 1])}><ChevronRight size={17}/></Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" aria-pressed={mark === "Flagged"} onClick={() => toggle("Flagged")}><Flag size={15}/>{mark === "Flagged" ? "Unflag" : "Flag issue"}</Button>
                <Button onClick={() => toggle("Reviewed")}>{mark === "Reviewed" ? "Undo review" : index < filtered.length - 1 ? "Mark reviewed & next" : "Mark reviewed"}</Button>
              </div>
            </div>
          </>}
      </div>
    </Card>
  </div>;
}

function Transcript({ section, text, raw }: { section: CorpusSection; text?: string; raw: boolean }) {
  if (text === undefined) return <p role="status">Loading text…</p>;
  if (raw) return <pre className="whitespace-pre-wrap wrap-anywhere t-small">{text}</pre>;
  return <div className="space-y-4 text-base leading-7 whitespace-pre-line wrap-anywhere [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-2">
    {section.kind === "example" && <h3 className="t-h2 text-blue">Question</h3>}
    {paragraphs(text, section.kind).map((p, i) =>
      section.kind === "example" && /^(Solution|Given|Final answer|Answer)$/.test(p)
        ? <h3 key={i} className="border-t border-subtle pt-5 t-h2 text-blue">{p}</h3>
        : <div key={i} className="overflow-x-auto py-1"><MathText text={p}/></div>)}
  </div>;
}

function Figures({ id, section }: { id: string; section: CorpusSection }) {
  const [figures, setFigures] = useState<BookFigure[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    corpusApi.section(id, section.id).then(r => { if (active) setFigures(r.figures || []); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [id, section.id, retry]);
  if (error) return <Button variant="secondary" onClick={() => { setError(false); setRetry(retry + 1); }}>Retry loading figures</Button>;
  if (!figures) return <p role="status">Loading figures…</p>;
  return figures.map((f, i) => <figure key={i} className="my-5">
    <img className="max-h-96 max-w-full rounded-lg" alt={f.caption || section.heading} src={"data:image/jpeg;base64," + f.jpeg}/>
    <figcaption className="t-small text-fg2">{f.caption} · p. {f.page}</figcaption>
  </figure>);
}
