"use client";
import { ExamTopics } from "./ExamTopics";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { ScriptSource, type SourceChoice } from "@/components/ScriptSource";
import { materialTopics, pageLabel, type CorpusDetail } from "@/lib/corpus";
import { useCorpora } from "@/lib/corpusClient";
import { WorkedExampleCounts } from "@/components/WorkedExampleCounts";
import { DEFAULT_WORKED_EXAMPLE_COUNTS, LESSON_WORKED_EXAMPLE_LIMIT, MAX_EXERCISE_QUESTIONS, exerciseSize } from "@/lib/exerciseSettings";
import { PRESETS } from "@/lib/presets";
import { resolveNarrator, updateSettings, useCanClone, useHydrated, useStore } from "@/lib/store";
import { TopicList, type ChapterItem, type Picker } from "@/app/topics/TopicList";

type Unit = { name: string; marks?: number; chapters: ChapterItem[] };
type InitialSelection = { chapterId: string; keys: string[]; title: string; openTopic: string };

export function NewLessonForm({ exam, board, grade, subject, units, context, initial, initialSource, material }: {
  exam?: string;
  material?: CorpusDetail | null;
  board: string;
  grade: number;
  subject: string;
  units: Unit[];
  context: React.ComponentProps<typeof TopicList>["context"];
  initial?: InitialSelection;
  /** Material to start with, when coming from its page. Otherwise scripts are AI generated. */
  initialSource?: string;
}) {
  const router = useRouter();
  const settings = useStore((s) => s.settings);
  const canClone = useCanClone();
  const cloneReady = useStore((s) => s.voice.status === "ready") && canClone;
  const topics = materialTopics(material?.sections ?? []);
  const [search, setSearch] = useState("");
  const shown = material?.files.map(file => ({
    file,
    list: topics.filter(({ section: s }) => s.fileId === file.id && [file.name, s.heading, s.summary].join(" ").toLowerCase().includes(search.trim().toLowerCase())),
  })).filter(group => group.list.length);
  const [chapter, setChapter] = useState(exam ?? initial?.chapterId ?? "");
  const [picked, setPicked] = useState(() => new Set(material && topics.length === 1 ? [topics[0].section.id] : initial?.keys));
  const [title, setTitle] = useState(material?.name ?? initial?.title ?? "");
  const [includeExamples, setIncludeExamples] = useState(!material);
  const [exampleCounts, setExampleCounts] = useState(DEFAULT_WORKED_EXAMPLE_COUNTS);
  const [length, setLength] = useState<string>(settings.length ?? "medium");
  const [style, setStyle] = useState<string>(settings.style ?? "intuitive");
  const [examples, setExamples] = useState<boolean>(settings.examples ?? false);
  const [narrator, setNarrator] = useState<string>(resolveNarrator(settings.narrator, cloneReady));
  const [source, setSource] = useState<SourceChoice>(initialSource ? { corpusId: initialSource, mode: "close" } : null);
  const { corpora } = useCorpora();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announce, setAnnounce] = useState("");
  /** A tick in another chapter while this one has picks: held until the teacher confirms the switch. */
  const [pending, setPending] = useState<{ chapter: ChapterItem; apply: () => void } | null>(null);
  const all = units.flatMap((u) => u.chapters);
  const current = exam ? { name: exam } : material ?? all.find((c) => c.id === chapter);
  // Remember this board/class/subject (and the chapter once one is ticked) for Home's "Continue" card.
  const chapterName = current?.name;
  const hydrated = useHydrated();
  const last = settings.lastSyllabus;
  useEffect(() => {
    if (exam || material || !hydrated) return;
    if (last && last.board === board && last.grade === grade && last.subject === subject && (!chapterName || last.chapterName === chapterName)) return;
    updateSettings({ lastSyllabus: { board, grade, subject, chapterName: chapterName ?? (last?.board === board && last.grade === grade && last.subject === subject ? last.chapterName : undefined), at: Date.now() } });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `last` is read, not watched: writing it must not re-run this.
  }, [exam, material, hydrated, board, grade, subject, chapterName]);
  // A lesson covers one chapter. Ticking in another chapter asks first, instead of silently dropping the picks.
  const guard = (ch: ChapterItem, apply: () => void) => {
    if (ch.id !== chapter && picked.size > 0) setPending({ chapter: ch, apply });
    else apply();
  };
  const picker: Picker = {
    chapterId: chapter || null, picked,
    toggle: (ch, keys) => guard(ch, () => {
      const base = ch.id === chapter ? new Set(picked) : new Set<string>();
      const all = keys.every((key) => base.has(key));
      for (const key of keys) {
        if (all) base.delete(key);
        else base.add(key);
      }
      setChapter(ch.id); setPicked(base);
      setAnnounce(`${base.size} selected from ${ch.name}.`);
    }),
  };
  const selection = [...picked].map((k) => {
    if (k.startsWith("topic:")) return { kind: "topic" as const, name: k.slice(6) };
    const [within, name] = k.slice(4).split("\u0000");
    return { kind: "topic" as const, name, within };
  });
  const examplesPerItem = exerciseSize(exampleCounts);
  const tooManyExamples = examplesPerItem * picked.size > LESSON_WORKED_EXAMPLE_LIMIT;
  const invalidExampleCounts = examplesPerItem < 1 || examplesPerItem > MAX_EXERCISE_QUESTIONS || tooManyExamples;

  const create = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/lessons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ board, grade, subject, chapterId: chapter, title: title || undefined, settings: { length, style, narrator, examples }, selection: material ? undefined : selection, materialTopics: material ? [...picked] : undefined, source }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't create the lesson");
      const next = includeExamples ? new URLSearchParams({ suggestExamples: "1", exampleCounts: JSON.stringify(exampleCounts) }) : null;
      router.push(`/lessons/${d.id}${next ? `?${next}` : ""}`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  const select = "h-9 rounded-[7px] border border-subtle bg-surface px-2 t-small";
  return (
    <div data-tour="topics" className="flex flex-col gap-6">
      {exam ? <ExamTopics exam={exam} type={subject} onChange={setPicked} /> : material ? <div className="grid gap-4 mt-5">
        <input type="search" placeholder="Search files and topics" aria-label="Search files and topics" className={select} value={search} onChange={e => setSearch(e.target.value)} />
        {shown?.map(({ file, list }) => {
          const checked = list.every(t => picked.has(t.section.id));
          return <fieldset key={file.id} className="rounded-xl border border-subtle bg-surface px-4 divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-3 py-3">
              <strong className="truncate">{file.name}</strong>
              <button type="button" className="shrink-0 text-blue t-small" onClick={() => {
                const next = new Set(picked);
                for (const {section} of list) checked ? next.delete(section.id) : next.add(section.id);
                setPicked(next);
              }}>{checked ? "Clear" : "Select"} {list.length} {search ? "shown" : "topics"}</button>
            </div>
            {list.map(({section: s}) => <label key={s.id} className="flex items-start cursor-pointer gap-3 py-3">
              <input type="checkbox" className="mt-1 size-4 shrink-0" checked={picked.has(s.id)} onChange={e => {
                const next = new Set(picked);
                if (e.target.checked) next.add(s.id); else next.delete(s.id);
                setPicked(next);
              }} />
              <span className="flex-1">{s.heading}<span className="block t-small text-fg2">{s.summary}</span></span>
              <span className="t-caption text-fg2">{pageLabel(s)}</span>
            </label>)}
          </fieldset>;
        })}
        {search && <p className="t-small text-fg2">{shown?.length ? "Showing matches for" : "No topics found for"} “{search}” · <button className="text-blue" onClick={() => setSearch("")}>Clear search</button></p>}
      </div> : <TopicList units={units} context={context} picker={picker} initialTopic={initial?.openTopic} />}
      <p className="sr-only" role="status">{announce}</p>

      {pending && current && (
        <dialog ref={(el) => { if (el && !el.open) el.showModal(); }} onCancel={() => setPending(null)} aria-labelledby="switch-title" className="m-auto w-[min(92vw,36rem)] text-fg backdrop:bg-black/50 rounded-[10px] border border-yellow bg-surface elev-2 p-4 flex flex-wrap items-center gap-3">
          <p id="switch-title" className="flex-1 min-w-60">
            A lesson covers one chapter. Switch to <b>{pending.chapter.name}</b>? Your {picked.size} pick{picked.size === 1 ? "" : "s"} from <b>{current.name}</b> will be cleared.
          </p>
          <Button variant="secondary" autoFocus onClick={() => setPending(null)}>Keep {current.name}</Button>
          <Button onClick={() => { const p = pending; setPending(null); p.apply(); }}>Switch chapter</Button>
        </dialog>
      )}

      {current && picked.size > 0 && !pending && (
        <section data-tour="details" aria-label="Lesson details" id="lesson-details" tabIndex={-1} className="mt-5 scroll-mt-24 rounded-[10px] border border-subtle bg-surface elev-1 p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Title (default: ${current.name})`} aria-label="Lesson title" className="flex-1 min-w-48 h-9 rounded-[7px] border border-subtle bg-surface px-3" />
            <select value={length} onChange={(e) => setLength(e.target.value)} aria-label="Depth" className={select}>
              <option value="short">Quick (~2 min)</option><option value="medium">Standard (~4 min)</option><option value="deep">Deep dive (~7 min)</option>
            </select>
            {!exam && !material && <ScriptSource value={source} corpora={corpora} scope={{ board, grade, subject }} onChange={setSource} disabled={busy} className={select} />}
            {source ? <span className="t-small text-fg2">Style from material</span> : <select value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Style" className={select}>
              <option value="intuitive">Intuitive</option><option value="rigorous">Rigorous</option><option value="eli5">ELI5 (simple words)</option>
            </select>}
            <label className="inline-flex items-center gap-2 t-small text-fg2">
              <input type="checkbox" checked={examples || (style === "eli5" && !source)} disabled={style === "eli5" && !source} onChange={(e) => setExamples(e.target.checked)} className="size-6 accent-[var(--accent-blue)]" />
              Use examples in narration
            </label>
            <select value={narrator} onChange={(e) => setNarrator(e.target.value)} aria-label="Narrator" className={select}>
              {cloneReady && <option value="clone">My voice</option>}
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.languageLabel}</option>)}
            </select>
            <span className="t-small text-fg2">{picked.size} explainer video{picked.size === 1 ? "" : "s"} from {current.name}</span>
            <label className="flex items-center gap-2 t-small text-fg2">
              <input type="checkbox" checked={includeExamples} onChange={(e) => setIncludeExamples(e.target.checked)} className="size-6" />
              Add separate worked examples with solutions
            </label>
            <Button data-tour="create" onClick={create} disabled={busy || (includeExamples && invalidExampleCounts)}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy ? "Creating…" : "Create lesson"}</Button>
          </div>
          {includeExamples && (
            <details className="rounded-[7px] border border-subtle p-2.5">
              <summary className="cursor-pointer t-small font-medium">Customize worked examples · {examplesPerItem} per item</summary>
              <div className="mt-3"><WorkedExampleCounts counts={exampleCounts} onChange={setExampleCounts} disabled={busy} /></div>
            </details>
          )}
          {includeExamples && invalidExampleCounts && <p role="status" className="t-small text-red">
            {tooManyExamples ? `A lesson holds up to ${LESSON_WORKED_EXAMPLE_LIMIT} worked examples. Reduce the counts or select fewer topics.`
              : `Choose 1–${MAX_EXERCISE_QUESTIONS} worked examples per item.`}
          </p>}
          {error && <p role="alert" className="text-red t-small">{error}</p>}
        </section>
      )}
    </div>
  );
}
