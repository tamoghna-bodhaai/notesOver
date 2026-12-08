"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Plus, Sparkles, Wand2 } from "lucide-react";
import { sendMessage, useStore } from "@/lib/store";
import type { Video } from "@/lib/types";

export type TopicItem = { name: string; subtopics: string[] };
export type ConceptItem = { id: string; name: string; renderer: string; builtOn: string[] };
export type ChapterItem = { id: string; name: string; discipline?: string; formative: boolean; topics: TopicItem[]; concepts: ConceptItem[] };
type Unit = { name: string; marks?: number; chapters: ChapterItem[] };
type Context = { board: string; boardLabel: string; grade: number; subject: string; subjectId: string };

/**
 * Pick mode (lesson builder): checkboxes replace the "Video" buttons. Keys are
 * "topic:<name>", "sub:<topic>\u0000<subtopic>" and "concept:<id>", always within one chapter.
 */
export type Picker = { chapterId: string | null; picked: Set<string>; toggle: (chapter: ChapterItem, key: string) => void; toggleChapter: (chapter: ChapterItem) => void };
export const chapterKeys = (ch: ChapterItem) => [...ch.topics.map((t) => `topic:${t.name}`), ...ch.concepts.map((c) => `concept:${c.id}`)];

const RENDERER_HINT: Record<string, string> = {
  manim: "Animated maths & diagrams",
  "manim+rdkit": "Molecular structures",
  "3d": "3D model",
  "svg-motion": "Animated illustration",
};

export function TopicList({ units, context, picker, initialTopic }: { units: Unit[]; context: Context; picker?: Picker; initialTopic?: string }) {
  const [open, setOpen] = useState<string | null>(picker?.chapterId ?? null);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const match = (ch: ChapterItem) => !q || ch.name.toLowerCase().includes(q) || ch.concepts.some((c) => c.name.toLowerCase().includes(q)) || ch.topics.some((t) => t.name.toLowerCase().includes(q) || t.subtopics.some((x) => x.toLowerCase().includes(q)));

  return (
    <div className="mt-4">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chapters, topics and subtopics" aria-label="Search chapters, topics and subtopics"
        className="w-full h-10 px-3.5 rounded-[8px] border border-subtle bg-surface t-small placeholder:text-fg3 focus:outline-none focus:border-fg3" />
      {units.map((u) => {
        const chapters = u.chapters.filter(match);
        if (!chapters.length) return null;
        return (
          <section key={u.name} className="mt-7">
            <h2 className="t-caption text-fg3 uppercase tracking-wide flex gap-2">{u.name}{u.marks ? <span>· {u.marks} marks</span> : null}</h2>
            <ul className="mt-2 flex flex-col gap-2">
              {chapters.map((ch) => {
                const isOpen = open === ch.id || !!q;
                const mine = picker?.chapterId === ch.id;
                const count = mine ? picker!.picked.size : 0;
                const all = mine && chapterKeys(ch).every((k) => picker!.picked.has(k));
                return (
                  <li key={ch.id} className={`rounded-[10px] border bg-surface elev-1 ${count ? "border-blue" : "border-subtle"}`}>
                    <div className="flex items-center">
                    {picker && (
                      <input type="checkbox" aria-label={`Select all of ${ch.name}`} checked={all} ref={(el) => { if (el) el.indeterminate = count > 0 && !all; }}
                        onChange={() => picker.toggleChapter(ch)} className="ml-4 size-4 shrink-0" />
                    )}
                    <button onClick={() => setOpen(isOpen && !q ? null : ch.id)} aria-expanded={isOpen}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left">
                      <span className="flex-1 min-w-0">
                        <span className="font-medium">{ch.name}</span>
                        <span className="ml-2 t-caption text-fg3">
                          {ch.discipline && context.subject === "Science" ? `${ch.discipline} · ` : ""}{ch.topics.length} topic{ch.topics.length === 1 ? "" : "s"}{ch.concepts.length ? ` · ${ch.concepts.length} ready-made visual${ch.concepts.length === 1 ? "" : "s"}` : ""}{ch.formative ? " · not in board exam" : ""}
                        </span>
                      </span>
                      {count > 0 && <span className="t-caption text-blue">{count} selected</span>}
                      <ChevronDown size={18} aria-hidden className={`text-fg3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    </div>
                    {isOpen && (
                      <div className="px-4 pb-4">
                        {ch.topics.length > 0 && (
                          <>
                            <p className="t-caption text-fg3 uppercase tracking-wide">Topics &amp; subtopics</p>
                            <ul className="mt-1.5 flex flex-col divide-y divide-subtle rounded-[8px] border border-subtle bg-canvas">
                              {ch.topics.map((t) => <TopicRow key={t.name} topic={t} chapter={ch} context={context} query={q} picker={picker} initiallyOpen={t.name === initialTopic} />)}
                            </ul>
                          </>
                        )}
                        {ch.concepts.length > 0 && (
                          <>
                            <p className="mt-4 t-caption text-fg3 uppercase tracking-wide">Ready-made concept visuals</p>
                            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                              {ch.concepts.map((c) => picker ? <ConceptPick key={c.id} concept={c} chapter={ch} picker={picker} /> : <ConceptCard key={c.id} concept={c} chapter={ch} context={context} />)}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {q && units.every((u) => !u.chapters.some(match)) && <p className="mt-8 text-fg2">Nothing matches “{query}”.</p>}
    </div>
  );
}

function useCreateVideo(context: Context, chapter: ChapterItem) {
  const router = useRouter();
  const settings = useStore((s) => s.settings);
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const [busy, setBusy] = useState(false);
  const create = (subject: string, note?: string, within?: string) => {
    setBusy(true);
    const narrator = settings.narrator && (settings.narrator !== "clone" || cloneReady) ? settings.narrator : "hinglish-f";
    const length: Video["length"] = settings.length ?? "medium";
    const style: Video["style"] = settings.style ?? "intuitive";
    const extra = note?.trim() ? `\n\nTeacher's note: ${note.trim()}` : "";
    const where = within ? `chapter: ${chapter.name}, topic: ${within}` : `chapter: ${chapter.name}`;
    const text = `Explain "${subject}" for a ${context.boardLabel} Class ${context.grade} ${context.subject} student (${where}).${extra}`;
    router.push(`/chat/${sendMessage(null, text, [], { narrator, length, style }, subject)}`);
  };
  return { busy, create };
}

function Check({ picker, chapter, k, label }: { picker: Picker; chapter: ChapterItem; k: string; label: string }) {
  return <input type="checkbox" aria-label={`Add ${label} to the lesson`} checked={picker.chapterId === chapter.id && picker.picked.has(k)} onChange={() => picker.toggle(chapter, k)} className="size-4 shrink-0" />;
}

function ConceptPick({ concept, chapter, picker }: { concept: ConceptItem; chapter: ChapterItem; picker: Picker }) {
  return (
    <label className="rounded-[8px] border border-subtle bg-canvas p-3 flex gap-2.5 items-start cursor-pointer">
      <span className="mt-0.5"><Check picker={picker} chapter={chapter} k={`concept:${concept.id}`} label={concept.name} /></span>
      <span>
        <span className="block t-small font-medium">{concept.name}</span>
        <span className="block t-caption text-fg3">{RENDERER_HINT[concept.renderer] ?? concept.renderer}{concept.builtOn.length ? ` · builds on ${concept.builtOn.join(", ")}` : ""}</span>
      </span>
    </label>
  );
}

function TopicRow({ topic, chapter, context, query, picker, initiallyOpen }: { topic: TopicItem; chapter: ChapterItem; context: Context; query: string; picker?: Picker; initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const { busy, create } = useCreateVideo(context, chapter);
  const shown = open || (!!query && topic.subtopics.some((x) => x.toLowerCase().includes(query)));
  const btn = "shrink-0 h-8 px-2.5 rounded-[6px] border border-subtle t-caption text-fg2 hover:text-fg hover:border-fg3 flex items-center gap-1 disabled:opacity-60";
  return (
    <li className="px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button onClick={() => setOpen(!shown)} disabled={!topic.subtopics.length} aria-expanded={shown}
          className={`min-w-0 flex items-center gap-1.5 text-left t-small disabled:cursor-default ${picker ? "flex-1" : "w-full sm:flex-1"}`}>
          {topic.subtopics.length ? <ChevronRight size={14} className={`shrink-0 text-fg3 transition-transform ${shown ? "rotate-90" : ""}`} /> : <span className="w-3.5 shrink-0" />}
          <span className="min-w-0">{topic.name}{topic.subtopics.length ? <span className="ml-1.5 t-caption text-fg3">{topic.subtopics.length}</span> : null}</span>
        </button>
        {picker ? <Check picker={picker} chapter={chapter} k={`topic:${topic.name}`} label={topic.name} /> : (
          <div className="flex gap-1.5">
            <StartLesson context={context} chapter={chapter} item={{ topic: topic.name }} name={topic.name} />
            <button disabled={busy} onClick={() => create(topic.name)} className={btn} aria-label={`Quick video for ${topic.name}`} title="One-off video, not part of a lesson">
              {busy ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Sparkles size={12} aria-hidden />}Quick video
            </button>
          </div>
        )}
      </div>
      {shown && (
        <ul className="mt-1.5 ml-5 flex flex-col gap-1">
          {topic.subtopics.map((x) => (
            <li key={x} className="flex flex-wrap items-center gap-x-2 gap-y-1 t-small text-fg2">
              <span className={`min-w-0 ${picker ? "flex-1" : "w-full sm:flex-1"}`}>• {x}</span>
              {picker ? <Check picker={picker} chapter={chapter} k={`sub:${topic.name}\u0000${x}`} label={x} /> : (
                <div className="flex gap-1.5">
                  <StartLesson context={context} chapter={chapter} item={{ topic: topic.name, subtopic: x }} name={x} />
                  <button disabled={busy} onClick={() => create(x, undefined, topic.name)} className={btn} aria-label={`Quick video for ${x}`} title="One-off video, not part of a lesson">
                    <Sparkles size={12} aria-hidden />Quick video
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
    <Link href={`/lessons/new?${params}`} prefetch={false} aria-label={`Start lesson from ${name}`}
      className="inline-flex min-h-8 items-center gap-1 rounded-[6px] px-2 t-small font-medium text-blue hover:bg-blue/10">
      <Plus size={14} aria-hidden />Start lesson
    </Link>
  );
}

function ConceptCard({ concept, chapter, context }: { concept: ConceptItem; chapter: ChapterItem; context: Context }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const { busy, create: make } = useCreateVideo(context, chapter);
  const create = (withNote: boolean) => make(concept.name, withNote ? note : undefined);

  return (
    <div className="rounded-[8px] border border-subtle bg-canvas p-3 flex flex-col gap-2">
      <div>
        <p className="t-small font-medium">{concept.name}</p>
        <p className="t-caption text-fg3">{RENDERER_HINT[concept.renderer] ?? concept.renderer}{concept.builtOn.length ? ` · builds on ${concept.builtOn.join(", ")}` : ""}</p>
      </div>
      {editing && (
        <textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000}
          aria-label={`Note for the ${concept.name} video`}
          placeholder="e.g. use a cricket example, explain in Hinglish, skip the derivation"
          className="w-full rounded-[6px] border border-subtle bg-surface p-2 t-small placeholder:text-fg3 focus:outline-none focus:border-fg3" />
      )}
      <div className="flex flex-wrap gap-2">
        <StartLesson context={context} chapter={chapter} item={{ concept: concept.id }} name={concept.name} />
        <button disabled={busy} onClick={() => create(editing)}
          className="h-8 px-3 rounded-[6px] border border-subtle t-small text-fg2 hover:text-fg flex items-center gap-1.5 disabled:opacity-60">
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sparkles size={14} aria-hidden />}Quick video
        </button>
        {!editing && (
          <button onClick={() => setEditing(true)} className="h-8 px-3 rounded-[6px] border border-subtle t-small text-fg2 hover:text-fg flex items-center gap-1.5">
            <Wand2 size={14} aria-hidden />Add a note
          </button>
        )}
      </div>
    </div>
  );
}
