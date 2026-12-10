"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Plus, Zap } from "lucide-react";
import { resolveNarrator, sendMessage, useCanClone, useStore } from "@/lib/store";
import { subtopicKey, topicKey, topicKeys } from "@/lib/lessonOrder";
import type { Video } from "@/lib/types";

export type TopicItem = { name: string; subtopics: string[] };
export type ChapterItem = { id: string; name: string; discipline?: string; formative: boolean; topics: TopicItem[] };
type Unit = { name: string; marks?: number; chapters: ChapterItem[] };
type Context = { board: string; boardLabel: string; grade: number; subject: string; subjectId: string };

/**
 * Pick mode replaces the action buttons with checkboxes. Selection keys are
 * "topic:<name>" or "sub:<topic>\u0000<subtopic>", always within one chapter.
 */
export type Picker = { chapterId: string | null; picked: Set<string>; toggle: (chapter: ChapterItem, keys: string[]) => void };
const chapterKeys = (chapter: ChapterItem) => chapter.topics.flatMap(topicKeys);

export function TopicList({ units, context, picker, initialTopic }: { units: Unit[]; context: Context; picker?: Picker; initialTopic?: string }) {
  const [open, setOpen] = useState<string | null>(picker?.chapterId ?? null);
  const [query, setQuery] = useState("");
  const [closedResults, setClosedResults] = useState<string[]>([]);
  const q = query.trim().toLowerCase();
  const paperMarks = units.reduce((sum, unit) => sum + (unit.marks ?? 0), 0);
  const matches = (name: string) => name.toLowerCase().includes(q);
  const results = units.map((unit) => ({
    ...unit,
    chapters: unit.chapters.flatMap((chapter) => {
      const chapterMatches = matches(unit.name) || matches(chapter.name);
      const topics = chapter.topics.flatMap((topic) => {
        if (chapterMatches || matches(topic.name)) return [{ topic, subtopics: topic.subtopics, reveal: false }];
        const subtopics = topic.subtopics.filter(matches);
        return subtopics.length ? [{ topic, subtopics, reveal: true }] : [];
      });
      return topics.length ? [{ chapter, topics }] : [];
    }),
  }));

  return (
    <div className="mt-4">
      <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setClosedResults([]); }} placeholder="Search the syllabus" aria-label="Search the syllabus"
        className="w-full h-10 px-3.5 rounded-[8px] border border-subtle bg-surface t-small placeholder:text-fg3 focus:outline-none focus:border-fg3" />
      {results.map((u) => {
        const chapters = u.chapters;
        if (!chapters.length) return null;
        return (
          <section key={u.name} className="mt-7">
            <h2 className="t-caption text-fg3 uppercase tracking-wide flex flex-wrap items-center gap-x-2 gap-y-1">
              {u.name}
              {u.marks ? <MarksWeight marks={u.marks} paper={paperMarks} /> : null}
            </h2>
            <ul className="mt-2 flex flex-col gap-2">
              {chapters.map(({ chapter: ch, topics }) => {
                const isOpen = q ? !closedResults.includes(ch.id) : open === ch.id;
                const mine = picker?.chapterId === ch.id;
                const count = mine ? picker!.picked.size : 0;
                return (
                  <li key={ch.id} className={`rounded-[10px] border bg-surface elev-1 ${count ? "border-blue" : "border-subtle"}`}>
                    <div className="flex items-center">
                    {picker && (
                      <Check picker={picker} chapter={ch} keys={chapterKeys(ch)} label={`Add all topics and subtopics in ${ch.name} to the lesson`} className="ml-4" />
                    )}
                    <button onClick={() => {
                      if (q) setClosedResults((closed) => isOpen ? [...closed, ch.id] : closed.filter((id) => id !== ch.id));
                      else setOpen(isOpen ? null : ch.id);
                    }} aria-expanded={isOpen}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left">
                      <span className="flex-1 min-w-0">
                        <span className="font-medium">{ch.name}</span>
                        <span className="ml-2 t-caption text-fg3">
                          {ch.discipline && context.subject === "Science" ? `${ch.discipline} · ` : ""}{ch.topics.length} topic{ch.topics.length === 1 ? "" : "s"}{ch.formative ? " · not in board exam" : ""}
                        </span>
                      </span>
                      {count > 0 && <span className="t-caption text-blue">{count} selected</span>}
                      <ChevronDown size={18} aria-hidden className={`text-fg3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    </div>
                    {isOpen && (
                      <div className="px-4 pb-4">
                        <p className="t-caption text-fg3 uppercase tracking-wide">Topics &amp; subtopics</p>
                        <ul className="mt-1.5 flex flex-col divide-y divide-subtle rounded-[8px] border border-subtle bg-canvas">
                          {topics.map(({ topic, subtopics, reveal }) => <TopicRow key={topic.name} topic={topic} subtopics={subtopics} chapter={ch} context={context} reveal={reveal ? q : undefined} picker={picker} initiallyOpen={topic.name === initialTopic} />)}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {q && results.every((u) => !u.chapters.length) && <p role="status" className="mt-8 text-fg2">Nothing matches “{query}”.</p>}
    </div>
  );
}

function useCreateVideo(context: Context, chapter: ChapterItem) {
  const router = useRouter();
  const settings = useStore((s) => s.settings);
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const canClone = useCanClone();
  const [busy, setBusy] = useState(false);
  const create = (subject: string, within?: string) => {
    setBusy(true);
    const narrator = resolveNarrator(settings.narrator, canClone && cloneReady);
    const length: Video["length"] = settings.length ?? "medium";
    const style: Video["style"] = settings.style ?? "intuitive";
    const where = within ? `chapter: ${chapter.name}, topic: ${within}` : `chapter: ${chapter.name}`;
    const text = `Explain "${subject}" for a ${context.boardLabel} Class ${context.grade} ${context.subject} student (${where}).`;
    router.push(`/chat/${sendMessage(null, text, [], { narrator, length, style, studyText: subject }, subject)}`);
  };
  return { busy, create };
}

function Check({ picker, chapter, keys, label, className = "" }: { picker: Picker; chapter: ChapterItem; keys: string[]; label: string; className?: string }) {
  const count = picker.chapterId === chapter.id ? keys.filter((key) => picker.picked.has(key)).length : 0;
  const all = keys.length > 0 && count === keys.length;
  return <input type="checkbox" aria-label={label} checked={all}
    ref={(el) => { if (el) el.indeterminate = count > 0 && !all; }}
    onChange={() => picker.toggle(chapter, keys)} className={`size-4 shrink-0 ${className}`} />;
}

function TopicRow({ topic, subtopics, chapter, context, reveal, picker, initiallyOpen }: { topic: TopicItem; subtopics: string[]; chapter: ChapterItem; context: Context; reveal?: string; picker?: Picker; initiallyOpen: boolean }) {
  const [open, setOpen] = useState({ reveal, value: initiallyOpen || !!reveal });
  const { busy, create } = useCreateVideo(context, chapter);
  const shown = open.reveal === reveal ? open.value : initiallyOpen || !!reveal;
  const btn = "shrink-0 h-8 px-2.5 rounded-[6px] border border-subtle t-caption text-fg2 hover:text-fg hover:border-fg3 flex items-center gap-1 disabled:opacity-60";
  return (
    <li className="px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button onClick={() => setOpen({ reveal, value: !shown })} disabled={!topic.subtopics.length} aria-expanded={shown}
          className={`min-w-0 flex items-center gap-1.5 text-left t-small disabled:cursor-default ${picker ? "flex-1" : "w-full sm:flex-1"}`}>
          {topic.subtopics.length ? <ChevronRight size={14} className={`shrink-0 text-fg3 transition-transform ${shown ? "rotate-90" : ""}`} /> : <span className="w-3.5 shrink-0" />}
          <span className="min-w-0">{topic.name}{topic.subtopics.length ? <span className="ml-1.5 t-caption text-fg3">{topic.subtopics.length}</span> : null}</span>
        </button>
        {picker ? <div className="flex items-center gap-1.5">
          <QuickIcon busy={busy} onClick={() => create(topic.name)} name={topic.name} />
          <Check picker={picker} chapter={chapter}
            keys={topicKeys(topic)}
            label={`Add ${topic.name}${topic.subtopics.length ? " and its subtopics" : ""} to the lesson`} />
        </div> : (
          <div className="flex gap-1.5">
            <StartLesson context={context} chapter={chapter} item={{ topic: topic.name }} name={topic.name} />
            <button disabled={busy} onClick={() => create(topic.name)} className={btn} aria-label={`Quick video for ${topic.name}`} title="One-off video, not part of a lesson">
              {busy ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Zap size={12} aria-hidden />}Quick video
            </button>
          </div>
        )}
      </div>
      {shown && subtopics.length > 0 && (
        <ul className="mt-1.5 ml-5 flex flex-col gap-1">
          {picker && (
            <li className="flex items-center gap-2 t-small text-fg2">
              <span className="flex-1">Topic overview</span>
              <Check picker={picker} chapter={chapter} keys={[topicKey(topic.name)]} label={`Add an overview of ${topic.name} to the lesson`} />
            </li>
          )}
          {subtopics.map((x) => (
            <li key={x} className="flex flex-wrap items-center gap-x-2 gap-y-1 t-small text-fg2">
              <span className={`min-w-0 ${picker ? "flex-1" : "w-full sm:flex-1"}`}>• {x}</span>
              {picker ? <div className="flex items-center gap-1.5">
                <QuickIcon busy={busy} onClick={() => create(x, topic.name)} name={x} />
                <Check picker={picker} chapter={chapter} keys={[subtopicKey(topic.name, x)]} label={`Add ${x} under ${topic.name} to the lesson`} />
              </div> : (
                <div className="flex gap-1.5">
                  <StartLesson context={context} chapter={chapter} item={{ topic: topic.name, subtopic: x }} name={x} />
                  <button disabled={busy} onClick={() => create(x, topic.name)} className={btn} aria-label={`Quick video for ${x}`} title="One-off video, not part of a lesson">
                    <Zap size={12} aria-hidden />Quick video
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function StartLesson({ context, chapter, item, name }: { context: Context; chapter: ChapterItem; item: Record<string, string>; name: string }) {
  const params = new URLSearchParams({ board: context.board, grade: String(context.grade), subject: context.subjectId, chapter: chapter.id, ...item });
  return (
    <Link href={`/lessons/new?${params}`} prefetch={false} aria-label={`Start lesson · ${name}`}
      className="inline-flex min-h-8 items-center gap-1 rounded-[6px] px-2 t-small font-medium text-blue hover:bg-blue/10">
      <Plus size={14} aria-hidden />Start lesson
    </Link>
  );
}

/** One-off video for a single topic, without adding it to the lesson. */
function QuickIcon({ busy, onClick, name }: { busy: boolean; onClick: () => void; name: string }) {
  return (
    <button type="button" disabled={busy} onClick={onClick} aria-label={`Quick video for ${name}`} title="Quick video: a one-off explanation, not part of a lesson"
      className="shrink-0 size-8 grid place-items-center rounded-[6px] text-fg3 hover:text-blue hover:bg-blue/10 disabled:opacity-60">
      {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Zap size={14} aria-hidden />}
    </button>
  );
}

/** Signature: how much of the board paper a unit carries, as a mint pill with a weight bar. */
function MarksWeight({ marks, paper }: { marks: number; paper: number }) {
  const share = paper ? Math.round((marks / paper) * 100) : 0;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-chip pl-1.5 pr-2.5 py-0.5 normal-case tracking-normal text-on-chip"
      title={paper ? `${marks} of ${paper} marks in the board paper` : undefined}>
      {paper > 0 && (
        <span aria-hidden className="relative h-1.5 w-14 overflow-hidden rounded-full bg-surface/80">
          <span className="absolute inset-y-0 left-0 rounded-full bg-blue" style={{ width: `${Math.max(share, 4)}%` }} />
        </span>
      )}
      <span className="font-medium tabular-nums">{marks} marks</span>
      {paper > 0 && <span className="tabular-nums opacity-75">· {share}% of paper</span>}
    </span>
  );
}
