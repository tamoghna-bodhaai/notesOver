"use client";
import { VineNode, VineSummary, vineListClass } from "@/components/ChapterVine";
import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDown, BookOpen, ArrowUp, FileDown, Check, ChevronDown, Copy, Download, ExternalLink, Loader2, MessageSquare, MonitorPlay, Pause, Pencil, Play, PlayCircle, Plus, RotateCcw, Clapperboard, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { ActionMenu, Breadcrumbs, Button, ButtonAnchor, ButtonLink, Card, EmptyState, MathText, usePageTitle, type MenuAction } from "@/components/ui";
import { lessonLevel, lengthLabel, styleWithExamples, subjectLabel } from "@/lib/labels";
import { presetById } from "@/lib/presets";
import { VideoOptions } from "@/components/VideoOptions";
import { ScriptSource, type SourceChoice } from "@/components/ScriptSource";
import { pageLabel, type LessonSource, type SourceRef } from "@/lib/corpus";
import { useCorpora } from "@/lib/corpusClient";
import { AssignStudents } from "@/components/AssignStudents";
import { StudentInvites } from "@/components/StudentInvites";
import { StudentTicket } from "@/components/StudentTicket";
import { LessonGarden } from "@/components/LessonGarden";
import { showBloom } from "@/lib/toasts";
import { WorksheetDialog } from "@/components/WorksheetDialog";
import { WorkedExampleCounts } from "@/components/WorkedExampleCounts";
import { stageLine } from "@/lib/videoProgress";
import { openLessonChat } from "@/lib/store";
import { LessonVideo } from "@/components/LessonVideo";
import { ExerciseDiagram } from "@/components/ExerciseDiagram";
import type { ExerciseFigure } from "@/lib/exerciseFigure";
import { LESSON_BATCH_LIMIT, LESSON_ITEM_LIMIT, PROBLEM_SOLVE_BATCH_LIMIT, lessonOutline, lessonSteps, topicName, topicParentName } from "@/lib/lessonOrder";
import type { WorksheetKind } from "@/lib/worksheetExport";
import {
  DEFAULT_EXERCISE_COUNTS, DEFAULT_WORKED_EXAMPLE_COUNTS, EXERCISE_TYPES, EXERCISE_TYPE_LABELS,
  LESSON_WORKED_EXAMPLE_LIMIT, MAX_EXERCISE_QUESTIONS, exerciseSize, missingWorkedExampleCounts, type ExerciseCounts, type ExerciseType,
} from "@/lib/exerciseSettings";
import type { Video } from "@/lib/types";

type Item = {
  id: string; kind: "topic" | "concept" | "problem"; exampleFor: string | null; exampleSkipped: boolean; exampleType: ExerciseType | null; text: string; answer: string | null; solution: string | null;
  exerciseFor: string | null; exercisePosition: number | null; exercisePublished: boolean; exerciseType: ExerciseType | null; exerciseFigure?: ExerciseFigure | null;
  videoId: string | null; status: "idle" | "running" | "paused" | "failed" | "done"; stage?: string; subStatus?: string; error?: string; title?: string; cached?: boolean;
  /** Where the lesson's material teaches this; missing until it has been looked up. */
  /** Set when the question is copied from the lesson's material. */
  sourceRef?: SourceRef | null;
  sourceMatch?: { covered: boolean; sections: { heading: string; pageStart: number; pageEnd: number }[] };
};
type Lesson = {
  id: string; title: string; board: string; grade: number; subject: string; chapterName: string;
  settings: { length: Video["length"]; style: Video["style"]; examples?: boolean; narrator: string }; shareToken: string | null; items: Item[];
  source: LessonSource | null; /** Why the material can't be used right now. */ sourceProblem?: string;
};
type Draft = { text: string; answer?: string; solution?: string; keep: boolean };
type ItemEdits = { text: string; answer: string; solution: string; exerciseFigure?: ExerciseFigure | null };
const EXERCISE_STATUS = { all: "All statuses", missing: "Not generated", draft: "Draft", published: "Published" } as const;
type ExerciseStatus = Exclude<keyof typeof EXERCISE_STATUS, "all">;

const KIND = { topic: { label: "Topic", cls: "border-teal/40 text-teal" }, concept: { label: "Concept visual", cls: "border-purple/40 text-purple" }, problem: { label: "Problem", cls: "border-blue/40 text-blue" } } as const;
const conceptName = (it: Item) => topicName(it.text);

async function api<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
  return d as T;
}

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [watching, setWatching] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; mode: "edit" | "replace" | "add" } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [exampleCustomization, setExampleCustomization] = useState<{ topicId: string | null; counts: ExerciseCounts } | null>(null);
  const [generatingExerciseFor, setGeneratingExerciseFor] = useState<string | null>(null);
  const [exerciseCustomization, setExerciseCustomization] = useState<{ topicId: string | null; counts: ExerciseCounts } | null>(null);
  const [discardingExercise, setDiscardingExercise] = useState<string | null>(null);
  const [exerciseFilter, setExerciseFilter] = useState<keyof typeof EXERCISE_STATUS>("all");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [solvingProblems, setSolvingProblems] = useState(false);
  const [extracting, setExtracting] = useState("");
  const [paste, setPaste] = useState("");
  const [streamKey, setStreamKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<{ id: string; kind: "remove" | "regen" } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [worksheetOpen, setWorksheetOpen] = useState<WorksheetKind | null>(null);

  const load = useCallback(() => api<Lesson>(`/api/lessons/${id}`).then(setLesson).catch((e) => setError(e.message)), [id]);
  useEffect(() => { void load(); }, [load]);

  const { corpora } = useCorpora();
  const [matching, setMatching] = useState(false);
  const matchRun = useRef<Promise<void> | null>(null);
  const matchTried = useRef("");
  /** Look up where the lesson's material teaches each topic. Does nothing for an AI-generated lesson. One at a time. */
  const matchSource = useCallback(() => {
    matchRun.current ??= (async () => {
      setMatching(true);
      try { setLesson(await api<Lesson>(`/api/lessons/${id}/source-match`, "POST")); matchTried.current = ""; }
      catch (e) { setError(e instanceof Error ? e.message : String(e)); }
      finally { setMatching(false); matchRun.current = null; }
    })();
    return matchRun.current;
  }, [id]);
  const unmatched = lesson?.source && !lesson.sourceProblem ? lesson.items.filter((it) => !it.exampleFor && !it.exerciseFor && !it.sourceMatch).map((it) => it.id).join() : "";
  useEffect(() => {
    const key = unmatched && `${lesson?.source?.corpusId}:${unmatched}`;
    if (!key || matchRun.current || matchTried.current === key) return;
    matchTried.current = key; // a failed lookup isn't repeated on every live update; generating tries again
    void matchSource();
  }, [unmatched, lesson?.source?.corpusId, matchSource]);

  const suggestExamples = useCallback(async (exampleFor?: string, counts?: ExerciseCounts) => {
    setSuggesting(true); setError(""); setNotice("");
    let added = 0;
    try {
      let batch: { added: number; requested: number; hasMore: boolean };
      do {
        batch = await api<typeof batch>(`/api/lessons/${id}/examples`, "POST", { suggest: true, exampleFor, counts });
        added += batch.added;
        if (added) setNotice(`Added ${added} worked example${added === 1 ? "" : "s"} with solutions.`);
      } while (batch.hasMore && batch.added === batch.requested);
      if (!added) setNotice(batch.requested ? "The lesson changed during generation. Review the examples and try again." : "The selected topics already have the requested examples.");
      if (batch.added < batch.requested) setError("Some examples were already present or could not be added. Review the examples and try again for the remaining questions.");
      else setExampleCustomization(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Worked examples couldn't be finished. Try again.");
    } finally {
      await load();
      setSuggesting(false);
    }
  }, [id, load]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("suggestExamples") !== "1") return;
    const raw = url.searchParams.get("exampleCounts");
    url.searchParams.delete("suggestExamples");
    url.searchParams.delete("exampleCounts");
    window.history.replaceState(null, "", url);
    let counts: ExerciseCounts | undefined;
    try { if (raw) counts = JSON.parse(raw); } catch { /* Use defaults for an invalid link. */ }
    // Match first, so the examples reuse it instead of looking the topics up again.
    void matchSource().then(() => suggestExamples(undefined, counts));
  }, [suggestExamples, matchSource]);

  // Live progress for every video in the lesson; reopened after a batch so new videos are included at once.
  useEffect(() => {
    const es = new EventSource(`/api/lessons/${id}/events`);
    es.onmessage = (e) => { const d = JSON.parse(e.data); if (d) setLesson(d); };
    return () => es.close();
  }, [id, streamKey]);

  // Bloom toasts when a video in this lesson finishes or fails while the page is open.
  const statusRef = useRef<Map<string, Item["status"]> | null>(null);
  useEffect(() => {
    if (!lesson) return;
    const prev = statusRef.current;
    statusRef.current = new Map(lesson.items.map((it) => [it.id, it.status]));
    if (!prev) return;
    const changed = (to: Item["status"]) => lesson.items.filter((it) => {
      const was = prev.get(it.id);
      return it.status === to && (was === "running" || was === "paused");
    });
    const label = (it: Item) => { const name = it.title || topicName(it.text); return name.length > 60 ? `${name.slice(0, 57)}…` : name; };
    const videos = lesson.items.filter((it) => !it.exerciseFor);
    const ready = videos.filter((it) => it.status === "done").length;
    const grown = changed("done");
    if (grown.length) showBloom({
      kind: "ready",
      title: grown.length === 1 ? `${label(grown[0])} is ready` : `${grown.length} videos are ready`,
      detail: `${lesson.title} · ${ready} of ${videos.length} lesson videos ready`,
      href: `/lessons/${lesson.id}#item-${grown[0].id}`,
      action: grown.length === 1 ? "Watch" : "Show",
      videoIds: grown.flatMap((it) => it.videoId ?? []),
    });
    const failed = changed("failed");
    if (failed.length) showBloom({
      kind: "failed",
      title: failed.length === 1 ? `“${label(failed[0])}” stopped` : `${failed.length} videos stopped`,
      detail: failed.length === 1 ? failed[0].error || "Open it to try again." : "Open the lesson to retry them.",
      href: `/lessons/${lesson.id}#item-${failed[0].id}`,
      action: "Show",
      videoIds: failed.flatMap((it) => it.videoId ?? []),
    });
  }, [lesson]);

  usePageTitle(lesson?.title);

  if (error && !lesson) return (
    <div className="mx-auto max-w-xl">
      <h1 className="sr-only">Lesson unavailable</h1>
      <EmptyState title={/not found/i.test(error) ? "We couldn't find that lesson." : "This lesson didn't load."} body={/not found/i.test(error) ? "It may have been deleted." : error}
        cta={<div className="flex flex-wrap justify-center gap-2">
          {!/not found/i.test(error) && <Button onClick={() => { setError(""); void load(); }}>Try again</Button>}
          <ButtonLink href="/lessons" variant={/not found/i.test(error) ? "primary" : "secondary"}>Back to lessons</ButtonLink>
        </div>} />
    </div>
  );
  if (!lesson) return <div role="status" className="grid place-items-center py-24 text-fg2"><Loader2 className="animate-spin" aria-hidden /><span className="sr-only">Loading lesson…</span></div>;

  const runnable = (it: Item) => it.status === "idle" || it.status === "failed";
  const runnableItems = lesson.items.filter(runnable);
  const selectAll = runnableItems.slice(0, LESSON_BATCH_LIMIT);
  const picked = lesson.items.filter((it) => selected.has(it.id));
  const toRun = picked.filter(runnable);
  const videos = lesson.items.filter((it) => !it.exerciseFor);
  const done = videos.filter((it) => it.status === "done").length;
  const running = videos.filter((it) => it.status === "running").length;
  const toggle = (itemId: string) => setSelected((s) => { const n = new Set(s); if (n.has(itemId)) n.delete(itemId); else n.add(itemId); return n; });

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); after?.(); await load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const generate = (ids: string[], force = false) => act(async () => {
    try {
      const r = await api<{ started: number; cached: number; skipped: number }>(`/api/lessons/${id}/generate`, "POST", { itemIds: ids, force });
      setSelected(new Set());
      const parts = [r.started && `${r.started} started`, r.cached && `${r.cached} reused from the library`, r.skipped && `${r.skipped} skipped`].filter(Boolean);
      setNotice(parts.join(" · ") || "Nothing to run.");
    } finally {
      setStreamKey((k) => k + 1);
    }
  });

  const groups = lessonOutline(lesson.items);
  const outline = groups.map(({ item }) => item);
  const topics = groups.filter(({ item }) => item.kind !== "problem");
  const problems = groups.filter(({ item }) => item.kind === "problem");
  const missingSolutions = problems.filter(({ item }) => !item.solution?.trim()).map(({ item }) => item.id);
  const examples = groups.flatMap((group) => group.examples);
  const examplesByTopic = new Map(topics.map(({ item, examples }) => [item.id, examples]));
  const exerciseTopics = new Set(groups.filter(({ questions }) => questions.length).map(({ item }) => item.id));
  const topicsReady = topics.filter(({ item }) => item.status === "done").length;
  const topicsRunning = topics.filter(({ item }) => item.status === "running").length;
  const examplesReady = examples.filter((example) => example.status === "done").length;
  const examplesRunning = examples.filter((example) => example.status === "running").length;
  // A worked example with a saved text solution is usable in class already; its video finishes it.
  const examplesTextOnly = examples.filter((example) => example.status !== "done" && example.solution?.trim()).length;
  const missingDefaultExamples = (examples: Item[]) => exerciseSize(missingWorkedExampleCounts(examples, DEFAULT_WORKED_EXAMPLE_COUNTS));
  const canSuggest = topics.some(({ item, examples }) => !item.exampleSkipped && missingDefaultExamples(examples) > 0);
  const exampleRoom = LESSON_WORKED_EXAMPLE_LIMIT - examples.length;
  const exerciseRows = groups.filter(({ item }) => item.kind === "topic").map(({ item, questions }) => {
    const status: ExerciseStatus = !questions.length ? "missing" : item.exercisePublished ? "published" : "draft";
    return { item, status, questions };
  });
  const missingExercises = exerciseRows.filter(({ status }) => status === "missing").map(({ item }) => item);
  const draftExercises = exerciseRows.filter(({ status }) => status === "draft").length;
  const publishedExercises = exerciseRows.filter(({ status }) => status === "published").length;
  const matchesExerciseFilter = (status: ExerciseStatus) => exerciseFilter === "all" || exerciseFilter === status;
  const exerciseUrl = (topicId: string) => `/api/lessons/${id}/items/${topicId}/exercise`;
  const studentSteps = lessonSteps(lesson.items);
  const canPresent = studentSteps.length > 0;
  const visibleVideos = studentSteps.filter((step) => step.kind === "video").length;
  const visibleSolutions = studentSteps.reduce((sum, step) => sum + (step.kind === "exercise" ? step.questions.filter((q) => q.ready).length : 0), 0);
  const gardenLeft = [
    problems.some(({ item }) => item.status !== "done") && "additional problem videos to make",
    topics.length - topicsReady && `${topics.length - topicsReady} explainer video${topics.length - topicsReady === 1 ? "" : "s"} to make`,
    exerciseRows.length - publishedExercises && `${exerciseRows.length - publishedExercises} exercise${exerciseRows.length - publishedExercises === 1 ? "" : "s"} to publish`,
    examples.length - examplesReady && `${examples.length - examplesReady} worked example video${examples.length - examplesReady === 1 ? "" : "s"} to make`,
  ].filter(Boolean);
  const gardenRemaining = gardenLeft.length
    ? `Before the whole lesson is ready for class: ${gardenLeft.join(", ")}.`
    : "Everything is ready. Present it, or share the playback link with your class.";

  const availableQuestionSlots = Math.max(0, LESSON_ITEM_LIMIT - lesson.items.filter((item) => !item.exampleFor).length);
  const toggleExampleCustomization = (topicId: string | null) => {
    setExampleCustomization((current) => current?.topicId === topicId ? null : { topicId, counts: DEFAULT_WORKED_EXAMPLE_COUNTS });
  };
  const exampleOptions = (topicId: string | null) => {
    if (exampleCustomization?.topicId !== topicId) return null;
    const { counts } = exampleCustomization;
    const total = exerciseSize(counts);
    const targets = topics.filter(({ item }) => topicId ? item.id === topicId : !item.exampleSkipped);
    const added = targets.reduce((sum, { examples }) => sum + exerciseSize(missingWorkedExampleCounts(examples, counts)), 0);
    const canGenerate = total > 0 && total <= MAX_EXERCISE_QUESTIONS && added > 0 && added <= exampleRoom;
    return (
      <form className="mt-3 rounded-[8px] border border-subtle bg-raised p-3" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !suggesting && canGenerate) void suggestExamples(topicId ?? undefined, counts);
      }}>
        <WorkedExampleCounts counts={counts} disabled={busy || suggesting} onChange={(next) => setExampleCustomization({ topicId, counts: next })} />
        <p className="mt-2 t-small text-fg2">Existing examples count toward these totals and stay in the lesson.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy || suggesting || !canGenerate}>Generate custom examples</Button>
          <span role="status" className="t-small text-fg2">
            {total < 1 || total > MAX_EXERCISE_QUESTIONS ? `Choose 1–${MAX_EXERCISE_QUESTIONS} examples per item`
              : added > exampleRoom ? `Room for ${exampleRoom} more examples` : `${added} new example${added === 1 ? "" : "s"}`}
          </span>
        </div>
      </form>
    );
  };
  const generateExercises = async (topics: Item[], counts?: ExerciseCounts) => {
    setBusy(true);
    setError("");
    setNotice("");
    let created = 0;
    let topicCount = 0;
    const questionCount = exerciseSize(counts ?? DEFAULT_EXERCISE_COUNTS);
    const capacity = Math.floor(availableQuestionSlots / questionCount);
    try {
      for (const topic of topics.slice(0, capacity)) {
        setGeneratingExerciseFor(topic.id);
        const result = await api<{ created: boolean }>(exerciseUrl(topic.id), "POST", counts && { counts });
        if (result.created) created++;
        topicCount++;
      }
      if (topicCount < topics.length) {
        setError(`Stopped before ${conceptName(topics[topicCount])}. There is room for fewer than ${questionCount} more questions in this lesson.`);
      } else {
        setExerciseCustomization(null);
      }
    } catch (e) {
      setError(`Stopped at ${conceptName(topics[topicCount])}. ${e instanceof Error ? e.message : "Try again."}`);
    } finally {
      if (created) setNotice(`Added ${created} draft exercise${created === 1 ? "" : "s"} for review.`);
      if (!created && topicCount === topics.length) setNotice("These topics already have exercises.");
      await load();
      setGeneratingExerciseFor(null);
      setBusy(false);
    }
  };

  const toggleExerciseCustomization = (topicId: string | null) => {
    setExerciseCustomization((current) => current?.topicId === topicId ? null : { topicId, counts: DEFAULT_EXERCISE_COUNTS });
  };

  const exerciseOptions = (targets: Item[], topicId: string | null) => {
    if (exerciseCustomization?.topicId !== topicId) return null;
    const { counts } = exerciseCustomization;
    const total = exerciseSize(counts);
    const limit = Math.min(MAX_EXERCISE_QUESTIONS, availableQuestionSlots);
    const panelId = topicId ? `exercise-options-${topicId}` : "exercise-options-all";
    return (
      <form id={panelId} className="mt-3 rounded-[8px] border border-subtle bg-raised p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !suggesting && total > 0 && total <= limit) void generateExercises(targets, counts);
        }}>
        <fieldset disabled={busy || suggesting}>
          <legend className="t-small font-medium">Questions per exercise</legend>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {EXERCISE_TYPES.map((type) => (
              <label key={type} className="flex flex-col justify-end gap-1 t-small">
                {EXERCISE_TYPE_LABELS[type]}
                <select className="min-h-9 rounded-[7px] border border-subtle bg-surface px-2"
                  value={counts[type]} onChange={(event) => {
                    const count = Number(event.target.value);
                    setExerciseCustomization({ topicId, counts: { ...counts, [type]: count } });
                  }}>
                  {Array.from({ length: MAX_EXERCISE_QUESTIONS + 1 }, (_, count) => <option key={count}>{count}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!total || total > limit}>
              {topicId ? "Generate custom exercise" : "Generate custom exercises"}
            </Button>
            <span role="status" className="t-small text-fg2">
              {total} selected · {limit ? `Choose 1–${limit}` : "No question slots available"}
              {topicId === null && total > 0 && total <= limit && total * targets.length > availableQuestionSlots
                && ` · Room for ${Math.floor(availableQuestionSlots / total)} of ${targets.length} exercises`}
            </span>
          </div>
        </fieldset>
      </form>
    );
  };

  const move = (itemId: string, dir: -1 | 1) => {
    const order = outline.map((item) => item.id);
    const idx = order.indexOf(itemId);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= order.length || busy) return;
    [order[idx], order[j]] = [order[j], order[idx]];
    void act(() => api(`/api/lessons/${id}`, "PATCH", { order }));
  };

  const extract = async (files: FileList | null, text?: string) => {
    setError(""); setExtracting(text ? "your text" : files?.[0]?.name ?? "");
    const all: Draft[] = [];
    try {
      const sources: (FormData | { text: string })[] = text ? [{ text }] : Array.from(files ?? []).map((f) => { const fd = new FormData(); fd.append("file", f); return fd; });
      for (const src of sources) {
        const r = await fetch("/api/extract", src instanceof FormData ? { method: "POST", body: src } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(src) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || `Extraction failed (${r.status})`);
        all.push(...(d.problems as Omit<Draft, "keep">[]).map((p) => ({ ...p, keep: true })));
      }
      setDrafts((cur) => [...(cur ?? []), ...all]);
      setPaste("");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setExtracting(""); if (fileRef.current) fileRef.current.value = ""; }
  };

  const solveMissing = async (itemIds: string[]) => {
    if (!itemIds.length) return;
    setSolvingProblems(true);
    let solved = 0;
    let failed = 0;
    try {
      for (let i = 0; i < itemIds.length; i += PROBLEM_SOLVE_BATCH_LIMIT) {
        const result = await api<{ solved: number; failed: number }>(`/api/lessons/${id}/problems/solve`, "POST", {
          itemIds: itemIds.slice(i, i + PROBLEM_SOLVE_BATCH_LIMIT),
        });
        solved += result.solved;
        failed += result.failed;
      }
      if (failed) setError(`Could not save a verified solution for ${failed} problem${failed === 1 ? "" : "s"}. Check that each question has all the information it needs, then try again.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not finish solving the additional problems. Try again.");
    } finally {
      setSolvingProblems(false);
      if (solved) setNotice(`Saved ${solved} step-by-step solution${solved === 1 ? "" : "s"}.`);
    }
  };

  const addDrafts = () => void act(async () => {
    const { added, missingSolutionIds } = await api<{ added: number; missingSolutionIds: string[] }>(
      `/api/lessons/${id}`, "POST", { problems: drafts?.filter((draft) => draft.keep) },
    );
    setDrafts(null);
    setNotice(`Added ${added} problem${added === 1 ? "" : "s"}.`);
    await solveMissing(missingSolutionIds);
  });

  const changeSource = (source: SourceChoice) => void act(() => api(`/api/lessons/${id}`, "PATCH", { source }),
    () => setNotice(source ? "New videos, worked examples and exercises will follow this material. Finished ones stay as they are." : "New videos, worked examples and exercises will be AI generated. Finished ones stay as they are."));

  const voice = presetById(lesson.settings.narrator)?.label ?? (lesson.settings.narrator === "clone" ? "your voice" : lesson.settings.narrator);
  const shareUrl = lesson.shareToken ? `${typeof window !== "undefined" ? window.location.origin : ""}/l/${lesson.shareToken}` : "";

  const lengthName = lengthLabel(lesson.settings.length);
  const hasWorksheet = lesson.items.some((it) => it.exerciseFor || (it.kind === "problem" && !it.exampleFor));
  const itemCard = (it: Item, idx: number, exercise?: Item, vine?: { last: boolean }) => {
    const example = !!it.exampleFor;
    const canEdit = !busy && !exercise?.exercisePublished && it.status !== "running" && it.status !== "paused";
    const explainer = it.kind !== "problem";
    const stepByStep = !explainer && !exercise;
    const anchor = example ? outline.find((item) => item.id === it.exampleFor) : undefined;
    const name = exercise ? `Question ${idx + 1} for ${conceptName(exercise)}` : it.title || (anchor ? `Worked example ${idx + 1} for ${conceptName(anchor)}` : explainer ? conceptName(it) : `Problem ${idx + 1}`);
    const position = outline.findIndex((item) => item.id === it.id);
    const parentTopic = it.kind === "topic" ? topicParentName(it.text) : undefined;
    // Older exercises always used the four default types in this order.
    const exerciseType = it.exerciseType ?? EXERCISE_TYPES[idx];
    const kind = exercise ? { label: `${idx + 1}. ${exerciseType ? EXERCISE_TYPE_LABELS[exerciseType] : "Question"}`, cls: "border-teal/40 text-teal" }
      : example ? { label: it.exampleType ? EXERCISE_TYPE_LABELS[it.exampleType] : "Worked example", cls: "border-blue/40 text-blue" }
      : parentTopic ? { ...KIND.topic, label: "Subtopic" } : KIND[it.kind];
    const topicExamples = examplesByTopic.get(it.id) ?? [];
    const attachments = [topicExamples.length ? "worked examples" : "", exerciseTopics.has(it.id) ? "exercise" : ""].filter(Boolean);
    const removeMessage = attachments.length
      ? `Remove this topic and its ${attachments.join(" and ")}? Their videos stay in your Library.`
      : "Remove this item from the lesson? Its video stays in your Library.";
    const asking = confirm?.id === it.id ? confirm.kind : null;
    const actions: MenuAction[] = [
      ...(it.videoId ? [{ label: "Open video page", icon: <ExternalLink size={15} />, href: `/videos/${it.videoId}?from=${encodeURIComponent(`/lessons/${id}#item-${it.id}`)}`, onSelect: () => {} }] : []),
      ...(it.status === "done" ? [{ label: "Make a fresh video", icon: <RefreshCw size={15} />, onSelect: () => setConfirm({ id: it.id, kind: "regen" }) }] : []),
      ...(!explainer && !example && !exercise ? [{ label: "Edit problem", icon: <Pencil size={15} />, disabled: !canEdit, onSelect: () => setEditing({ id: it.id, mode: "edit" }) }] : []),
      ...(!example && !exercise ? [
        { label: "Move up", icon: <ArrowUp size={15} />, disabled: busy || position === 0, onSelect: () => move(it.id, -1) },
        { label: "Move down", icon: <ArrowDown size={15} />, disabled: busy || position === outline.length - 1, onSelect: () => move(it.id, 1) },
        { label: "Remove from lesson", icon: <Trash2 size={15} />, destructive: true, onSelect: () => setConfirm({ id: it.id, kind: "remove" }) },
      ] : []),
    ];
    return (
      <li key={it.id} id={`item-${it.id}`} className={`scroll-mt-20 md:scroll-mt-32 ${vine ? "relative" : ""}`}>
        {vine && <VineNode status={it.status} last={vine.last} />}
        <Card className="p-3">
          <div className="flex items-center gap-2 flex-wrap">
            <input type="checkbox" aria-label={`Select ${name}`} checked={selected.has(it.id)} onChange={() => toggle(it.id)} disabled={!runnable(it)}
              title={runnable(it) ? undefined : "Already made or in progress"} className="size-4" />
            <span className={`t-caption px-2 py-0.5 rounded-full border ${kind.cls}`}>{kind.label}</span>
            <span className="inline-flex items-center gap-1 t-caption">
              {example && <span className="text-fg2">Video</span>}<Status it={it} />
            </span>
            <span className="flex-1" />
            <div className="flex items-center gap-1">
              {it.status === "done" && (
                <button disabled={!!opening} aria-label={`Open in chat: ${name}`}
                  className="h-9 px-3 inline-flex items-center gap-1.5 rounded-full t-small font-medium bg-blue text-on-accent hover:brightness-110 disabled:opacity-60"
                  onClick={async () => {
                    setOpening(it.id);
                    setError("");
                    try {
                      const playbackId = it.videoId ?? (await api<{ id: string }>(`/api/lessons/${id}/items/${it.id}`)).id;
                      const tid = await openLessonChat({
                        ...lesson.settings, lessonId: id, itemId: it.id, playbackId, title: it.title || name,
                      }, { text: it.text, answer: it.answer ?? undefined, solution: it.solution ?? undefined });
                      router.push(`/chat/${tid}`);
                    } catch {
                      setError("Couldn’t open this video in chat. Please try again.");
                    } finally {
                      setOpening(null);
                    }
                  }}>
                  {opening === it.id ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <MessageSquare size={15} aria-hidden />}
                  Open in chat
                </button>
              )}
              {it.status === "done" && (
                <button onClick={() => setWatching(watching === it.id ? null : it.id)} aria-expanded={watching === it.id} aria-label={`${watching === it.id ? "Close" : "Watch"} ${name}`}
                  className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-[7px] t-small font-medium text-blue hover:bg-raised">
                  {watching === it.id ? <X size={15} aria-hidden /> : <PlayCircle size={15} aria-hidden />}{watching === it.id ? "Close" : "Watch"}
                </button>
              )}
              {it.videoId && it.status === "running" && <TextBtn label={`Pause ${name}`} onClick={() => void act(() => api(`/api/videos/${it.videoId}/pause`, "POST"))}><Pause size={15} aria-hidden />Pause</TextBtn>}
              {it.videoId && it.status === "paused" && <TextBtn label={`Resume ${name}`} onClick={() => void act(() => api(`/api/videos/${it.videoId}/retry`, "POST"))}><Play size={15} aria-hidden />Resume</TextBtn>}
              {it.videoId && it.status === "failed" && <TextBtn label={`Retry ${name} (picks up from finished steps)`} onClick={() => void act(() => api(`/api/videos/${it.videoId}/retry`, "POST"))}><RotateCcw size={15} aria-hidden />Retry</TextBtn>}
              {actions.length > 0 && <ActionMenu label={`More actions for ${name}`} actions={actions} />}
            </div>
          </div>
          {asking && (
            <div role="alertdialog" aria-label={asking === "remove" ? `Remove ${name}?` : `Make a fresh video for ${name}?`} className="mt-2 flex flex-wrap items-center gap-2 rounded-[8px] bg-raised p-2.5 t-small">
              <span className="flex-1 min-w-48">{asking === "remove" ? removeMessage : "Make a fresh video? It counts as a new video this month."}</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirm(null)}>Cancel</Button>
              <Button disabled={busy} variant={asking === "remove" ? "destructive-solid" : "primary"} onClick={() => {
                setConfirm(null);
                if (asking === "remove") void act(() => api(`/api/lessons/${id}/items/${it.id}`, "DELETE"), () => setNotice(`Removed “${name}”.`));
                else void generate([it.id], true);
              }}>{asking === "remove" ? "Remove" : "Make it"}</Button>
            </div>
          )}
          <div className="mt-2 sm:pl-6">
            {editing?.id === it.id && editing.mode !== "add" ? (
              <EditItem key={editing.mode} it={it} mode={editing.mode} disabled={busy} onCancel={() => setEditing(null)}
                onSave={(b) => act(() => api(`/api/lessons/${id}/items/${it.id}`, "PATCH", b), () => setEditing(null))} />
            ) : (
              <>
                {anchor && <p className="mb-1 t-caption text-fg2">Topic <a href={`#item-${anchor.id}`} className="font-medium text-blue hover:underline">{conceptName(anchor)}</a></p>}
                {it.title && !exercise && <p className="font-medium">{it.title}</p>}
                {it.kind !== "problem" ? <p className="text-fg2">{conceptName(it)}{parentTopic && <span className="text-fg2"> · in {parentTopic}</span>}</p> : <MathText text={it.text} previewLines={exercise || example ? undefined : 3} className="text-fg2 whitespace-pre-wrap break-words" />}
                {!example && !exercise && it.sourceMatch && <SourceNote match={it.sourceMatch} question={!explainer} />}
                {it.sourceRef && <BookNote source={it.sourceRef} />}
                {it.exerciseFigure && <ExerciseDiagram figure={it.exerciseFigure} />}
                {it.solution ? (
                  <details className="mt-2 rounded-[7px] border border-subtle p-2">
                    <summary className="cursor-pointer t-small font-medium text-blue">{stepByStep ? "Step-by-step solution" : "Text solution"}</summary>
                    <div className="mt-2 text-fg2">
                      {stepByStep ? (
                        <ol className="list-decimal space-y-1 pl-5">
                          {it.solution.split(/\n+/).map((step) => step.trim()).filter(Boolean).map((step, index) => <li key={index}><MathText text={step} className="t-small break-words" /></li>)}
                        </ol>
                      ) : <MathText text={it.solution} className="t-small whitespace-pre-wrap break-words" />}
                      {it.answer && (
                        <div className="mt-2">
                          <span className="t-small font-medium">Final answer</span>
                          <MathText text={it.answer} className="t-small whitespace-pre-wrap break-words" />
                        </div>
                      )}
                    </div>
                  </details>
                ) : it.answer && <p className="t-small text-fg2 mt-1">Answer key: {it.answer}</p>}
                {it.status === "failed" && it.error && <p className="t-small text-red mt-1">{it.error}</p>}
              </>
            )}
            {exercise && !exercise.exercisePublished && editing?.id !== it.id && (
              <div className="mt-2">
                <Button variant="ghost" disabled={!canEdit} onClick={() => setEditing({ id: it.id, mode: "edit" })}>Edit question</Button>
              </div>
            )}
            {example && editing?.id !== it.id && (
              <div className="mt-2 flex flex-wrap gap-1">
                <Button variant="ghost" disabled={!canEdit} onClick={() => setEditing({ id: it.id, mode: "edit" })}>Edit example</Button>
                <Button variant="ghost" disabled={!canEdit} onClick={() => setEditing({ id: it.id, mode: "replace" })}>Replace</Button>
                <Button variant="ghost" disabled={!canEdit} onClick={() => void act(() => api(`/api/lessons/${id}/items/${it.id}`, "DELETE"), () => setNotice("Worked example removed."))}>Remove example</Button>
              </div>
            )}
            {explainer && (
              <div className="mt-2 border-t border-subtle pt-2">
                {editing?.id === it.id && editing.mode === "add" ? (
                  <EditItem mode="add" disabled={busy} onCancel={() => setEditing(null)}
                    onSave={(b) => act(() => api(`/api/lessons/${id}/examples`, "POST", { ...b, exampleFor: it.id }), () => setEditing(null))} />
                ) : (
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" disabled={busy || suggesting || !exampleRoom} onClick={() => setEditing({ id: it.id, mode: "add" })}><Plus size={15} aria-hidden />Add worked example</Button>
                    {missingDefaultExamples(topicExamples) > 0 && (
                      <Button variant="ghost" disabled={busy || suggesting || !exampleRoom} onClick={() => void suggestExamples(it.id)}>Generate worked examples</Button>
                    )}
                    <Button variant="ghost" disabled={busy || suggesting || !exampleRoom} aria-expanded={exampleCustomization?.topicId === it.id}
                      onClick={() => toggleExampleCustomization(it.id)}>Customize examples</Button>
                  </div>
                )}
                {exampleOptions(it.id)}
              </div>
            )}
            {watching === it.id && it.status === "done" && (
              <div className="mt-3"><LessonVideo key={it.videoId ?? it.id} lessonId={id} itemId={it.id} title={name} /></div>
            )}
          </div>
        </Card>
      </li>
    );
  };

  const exerciseCard = ({ item: topic, status, questions }: (typeof exerciseRows)[number]) => {
    const published = topic.exercisePublished;
    const textReady = questions.filter((question) => question.solution).length;
    const ready = questions.filter((question) => question.status === "done").length;
    const generating = questions.filter((question) => question.status === "running").length;
    const solutionIds = questions.filter(runnable).map((question) => question.id);
    const hasUnsavedEdit = questions.some((question) => question.id === editing?.id);
    const headingId = `exercise-heading-${topic.id}`;
    return (
      <li key={topic.id} id={`exercise-${topic.id}`} hidden={!matchesExerciseFilter(status)} className="scroll-mt-20 md:scroll-mt-32">
        <Card className="p-4">
          <section aria-labelledby={headingId}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 id={headingId} className="font-medium">{conceptName(topic)} exercise</h3>
                <p className="t-small text-fg2 mt-1">
                  <span className={published ? "font-medium text-green" : status === "draft" ? "font-medium text-teal" : undefined}>{EXERCISE_STATUS[status]}</span>
                  {textReady > 0 && ` · ${textReady} of ${questions.length} text solutions ready`}
                  {questions.length > 0 && ` · ${ready} of ${questions.length} video solutions ready`}
                  {generating > 0 && ` · ${generating} generating`}
                </p>
              </div>
              {status === "missing" && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" disabled={busy || suggesting} onClick={() => void generateExercises([topic])}>
                    {generatingExerciseFor === topic.id ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
                    {generatingExerciseFor === topic.id ? "Generating exercise…" : "Generate exercise"}
                  </Button>
                  <Button variant="ghost" disabled={busy || suggesting} aria-expanded={exerciseCustomization?.topicId === topic.id}
                    aria-controls={exerciseCustomization?.topicId === topic.id ? `exercise-options-${topic.id}` : undefined}
                    aria-label={`Customize exercise for ${conceptName(topic)}`} onClick={() => toggleExerciseCustomization(topic.id)}>Customize</Button>
                </div>
              )}
            </div>
            {status === "missing" && exerciseOptions([topic], topic.id)}
            {questions.length > 0 && (
              <details className="group mt-3 border-t border-subtle pt-2">
                <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-2 rounded-[7px] px-2 t-small font-medium text-blue hover:bg-raised [&::-webkit-details-marker]:hidden">
                  <ChevronDown size={15} className="group-open:rotate-180" aria-hidden />
                  {published ? "View questions" : "Review questions"}
                </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {!published && (
                    <Button variant="ghost" disabled={busy || hasUnsavedEdit} onClick={() => setDiscardingExercise(topic.id)}>Discard draft</Button>
                  )}
                  <Button variant={published ? "secondary" : "primary"} disabled={busy || hasUnsavedEdit}
                    onClick={() => void act(() => api(exerciseUrl(topic.id), "PATCH", { published: !published }),
                      () => setNotice(published ? "Exercise unpublished. You can edit the draft." : "Exercise published to the lesson's student links."))}>
                    {published ? "Unpublish" : "Publish exercise"}
                  </Button>
                </div>
                {discardingExercise === topic.id && !published && (
                  <div role="alertdialog" aria-label="Discard this draft exercise?" className="my-2 flex flex-wrap items-center gap-2 rounded-[8px] bg-raised p-2.5 t-small">
                    <span className="flex-1 min-w-48">Discard this draft and its questions? Its videos stay in your Library.</span>
                    <Button variant="secondary" autoFocus onClick={() => setDiscardingExercise(null)}>Cancel</Button>
                    <Button variant="destructive-solid" disabled={busy} onClick={() => void act(
                      () => api(exerciseUrl(topic.id), "DELETE"),
                      () => { setDiscardingExercise(null); setNotice("Exercise discarded."); },
                    )}>Discard</Button>
                  </div>
                )}
                <ol className="mt-3 flex flex-col gap-2">
                  {questions.map((question, index) => itemCard(question, index, topic))}
                </ol>
                {solutionIds.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Button variant="secondary" disabled={busy || hasUnsavedEdit} aria-describedby={`exercise-cost-${topic.id}`} onClick={() => void generate(solutionIds)}>
                      <MonitorPlay size={15} aria-hidden />Generate video solutions
                    </Button>
                    <span id={`exercise-cost-${topic.id}`} className="t-small text-fg2">{solutionIds.length} video solution{solutionIds.length === 1 ? "" : "s"}</span>
                  </div>
                )}
              </details>
            )}
          </section>
        </Card>
      </li>
    );
  };

  return (
    <div className="w-full max-w-[920px] mx-auto pb-24">
      {worksheetOpen && <WorksheetDialog lessonId={id} kind={worksheetOpen} onClose={() => setWorksheetOpen(null)} />}
      <Breadcrumbs items={[{ label: "Lessons", href: "/lessons" }, { label: lesson.title }]} />
      <div className="mt-2 flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="t-h1">{lesson.title}</h1>
          <p className="t-small text-fg2 mt-1">{lessonLevel(lesson.board, lesson.grade)} · {subjectLabel(lesson.subject)} · {lesson.chapterName}</p>
          <p className="t-small text-fg2 mt-0.5">
            <span className="font-medium text-fg">{done} of {videos.length} lesson videos ready · {publishedExercises} published {publishedExercises === 1 ? "exercise" : "exercises"}</span>
            {running ? ` · ${running} generating` : ""} · {lengthName} · {lesson.source ? "Style from material" : styleWithExamples(lesson.settings.style, lesson.settings.examples)} · narrated by {voice}
          </p>
          {lesson.source && <p className="mt-1.5 flex items-center gap-1.5 t-small text-fg2"><BookOpen size={15} strokeWidth={1.75} className="shrink-0" aria-hidden /><span>Written from {lesson.sourceProblem ? lesson.source.name : <Link href={`/textbooks/${lesson.source.corpusId}`} className="font-medium text-blue hover:underline">{lesson.source.name}</Link>}</span></p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink href="#lesson-settings" variant="ghost">Sharing</ButtonLink>
          {lesson.items.some((it) => it.status === "done") && (
            <ButtonAnchor variant="secondary" href={`/api/lessons/${id}/download`} download
              title="Download every finished video, numbered in teaching order, to play without internet">
              <Download size={16} aria-hidden />Save offline
            </ButtonAnchor>
          )}
          {hasWorksheet && (
            <Button variant="secondary" onClick={() => setWorksheetOpen("practice")} title="Download exercises and problems as a branded PDF or Word worksheet">
              <FileDown size={16} aria-hidden />Worksheet
            </Button>
          )}
          {canPresent
            ? <ButtonLink href={`/lessons/${id}/present`}><MonitorPlay size={16} aria-hidden />Present</ButtonLink>
            : <Button disabled title="Generate a video or publish an exercise to present"><MonitorPlay size={16} aria-hidden />Present</Button>}
          {confirmDelete ? (
            <span role="alertdialog" aria-label="Delete this lesson?" className="flex items-center gap-2 flex-wrap">
              <span className="t-small text-fg2">Delete lesson? Videos stay in your Library.</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirmDelete(false)}>Cancel</Button>
              <Button variant="destructive-solid" disabled={busy} onClick={() => void act(() => api(`/api/lessons/${id}`, "DELETE"), () => router.push("/lessons"))}>Delete</Button>
            </span>
          ) : <Button variant="ghost" aria-label="Delete lesson" title="Delete lesson" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden /></Button>}
        </div>
      </div>

      <section className="mt-6" aria-labelledby="lesson-overview">
        <h2 id="lesson-overview" className="t-h2">Lesson overview</h2>
        <LessonGarden remaining={gardenRemaining} rings={[
          { key: "videos", label: "Explainer videos", href: "#lesson-topics", color: "var(--accent-blue)",
            done: topicsReady, partial: topicsRunning, total: topics.length, value: `${topicsReady} / ${topics.length}`,
            detail: topicsRunning ? `${topicsRunning} generating` : topicsReady < topics.length ? `${topics.length - topicsReady} to make` : "all ready" },
          { key: "exercises", label: "Exercises published", href: "#lesson-exercises", color: "#5fae5a",
            done: publishedExercises, partial: draftExercises, total: exerciseRows.length, value: `${publishedExercises} / ${exerciseRows.length}`,
            progress: exerciseRows.length ? (publishedExercises + draftExercises * 0.5) / exerciseRows.length : 0,
            detail: draftExercises ? `${draftExercises} draft${draftExercises === 1 ? "" : "s"}` : exerciseRows.length && publishedExercises === exerciseRows.length ? "all published" : undefined },
          { key: "examples", label: "Worked example videos", href: "#lesson-examples", color: "#a9d96b",
            done: examplesReady, partial: examplesRunning, total: examples.length, value: examples.length ? `${examplesReady} / ${examples.length}` : "None",
            progress: examples.length ? (examplesReady + examplesTextOnly * 0.5) / examples.length : 0,
            detail: examplesRunning ? `${examplesRunning} generating` : examplesTextOnly ? `${examplesTextOnly} with text solution` : examples.length ? undefined : "none added" },
        ]} />
      </section>

      <div aria-live="polite" className="min-h-0">
        {error && <p role="alert" className="mt-4 text-red t-small">{error}</p>}
        {notice && <p className="mt-4 text-green t-small">{notice}</p>}
      </div>

      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="t-h2">Video generation</h2>
        <a href="#lesson-problems" className="t-small font-medium text-blue hover:underline">Add problems</a>
      </div>
      <div className="md:sticky md:top-2 z-10 mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-subtle bg-surface elev-1 p-3">
        <label className="flex items-center gap-2 t-small min-h-9">
          <input type="checkbox" className="size-4" checked={selectAll.length > 0 && selectAll.every((it) => selected.has(it.id))}
            disabled={!selectAll.length}
            onChange={(e) => setSelected(e.target.checked ? new Set(selectAll.map((i) => i.id)) : new Set())} />
          {runnableItems.length > LESSON_BATCH_LIMIT ? `Select first ${LESSON_BATCH_LIMIT} not yet made` : "Select all not yet made"}
        </label>
        <span className="flex-1" />
        <div className="flex flex-wrap items-center gap-2" title="Applies to videos you generate from now on">
          <ScriptSource value={lesson.source} name={lesson.source?.name} corpora={corpora} scope={lesson} disabled={busy || matching} onChange={changeSource}
            className="h-9 rounded-full border border-subtle bg-canvas/40 px-3 t-small font-medium text-fg2 hover:text-fg" />
          <VideoOptions styleFrom={lesson.source ? "Style from material" : undefined} narrator={lesson.settings.narrator} length={lesson.settings.length as Video["length"]} style={lesson.settings.style as Video["style"]} examples={lesson.settings.examples}
            onChange={(o) => { setLesson({ ...lesson, settings: { ...lesson.settings, ...o } }); void act(() => api(`/api/lessons/${id}`, "PATCH", { settings: o })); }} />
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <span id="gen-hint" className="t-small text-fg2 flex-1 sm:flex-none">
            {toRun.length > LESSON_BATCH_LIMIT ? `Select up to ${LESSON_BATCH_LIMIT} items per batch` : toRun.length > 0 ? `${toRun.length} selected (reused videos don't count toward your limit)` : runnableItems.length ? "Tick items to generate" : "No items available to generate"}
          </span>
          <Button data-tour="generate" disabled={busy || matching || !!lesson.sourceProblem || !toRun.length || toRun.length > LESSON_BATCH_LIMIT} aria-describedby="gen-hint" onClick={() => void generate(toRun.map((i) => i.id))}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Clapperboard size={16} aria-hidden />}Generate{toRun.length ? ` ${toRun.length}` : ""}
          </Button>
        </div>
      </div>

      {lesson.sourceProblem && <p role="alert" className="mt-2 flex items-start gap-2 t-small text-yellow"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />{lesson.sourceProblem}</p>}
      {matching && <p role="status" className="mt-2 flex items-center gap-2 t-small text-fg2"><Loader2 size={15} className="animate-spin text-blue" aria-hidden />Finding these topics in {lesson.source?.name ?? "your material"}…</p>}

      <section id="lesson-topics" aria-labelledby="lesson-topics-heading" className="mt-6 scroll-mt-20 md:scroll-mt-32">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="lesson-topics-heading" className="t-h2">Explainer videos</h2>
          <VineSummary done={topicsReady} total={topics.length} running={topicsRunning} />
        </div>
        {topics.length ? (
          <ol className={`mt-3 grid gap-2 ${vineListClass}`}>
            {topics.map(({ item }, i) => itemCard(item, outline.indexOf(item), undefined, { last: i === topics.length - 1 }))}
          </ol>
        ) : <p className="mt-2 t-small text-fg2">No topics in this lesson yet.</p>}
      </section>

      <section id="lesson-exercises" aria-labelledby="lesson-exercises-heading" className="mt-6 scroll-mt-20 md:scroll-mt-32">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="lesson-exercises-heading" className="t-h2">Exercises</h2>
          {exerciseRows.length > 0 && <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 t-small">
              Status
              <select value={exerciseFilter} onChange={(event) => setExerciseFilter(event.target.value as typeof exerciseFilter)}
                className="min-h-9 rounded-[7px] border border-subtle bg-surface px-2">
                {Object.entries(EXERCISE_STATUS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
              </select>
            </label>
            {lesson.items.some((it) => it.exerciseFor) && (
              <Button variant="secondary" onClick={() => setWorksheetOpen("practice")}><FileDown size={16} aria-hidden />Download worksheet</Button>
            )}
            {missingExercises.length > 0 && (
              <>
                <Button variant="secondary" disabled={busy || suggesting} onClick={() => void generateExercises(missingExercises)}>
                  {generatingExerciseFor ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
                  {generatingExerciseFor ? "Generating exercises…" : "Generate missing exercises"}
                </Button>
                <Button variant="ghost" disabled={busy || suggesting} aria-expanded={exerciseCustomization?.topicId === null}
                  aria-controls={exerciseCustomization?.topicId === null ? "exercise-options-all" : undefined}
                  onClick={() => toggleExerciseCustomization(null)}>Customize missing exercises</Button>
              </>
            )}
          </div>}
        </div>
        {missingExercises.length > 0 && exerciseOptions(missingExercises, null)}
        {!exerciseRows.length ? <p className="mt-2 t-small text-fg2">There are no topics to generate exercises for.</p> : (
          <>
            <ol className="mt-3 grid gap-2">{exerciseRows.map(exerciseCard)}</ol>
            {!exerciseRows.some(({ status }) => matchesExerciseFilter(status)) && <p className="mt-2 t-small text-fg2">No exercises match this status.</p>}
          </>
        )}
      </section>

      <section id="lesson-examples" aria-labelledby="lesson-examples-heading" className="mt-6 scroll-mt-20 md:scroll-mt-32">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="lesson-examples-heading" className="t-h2">Worked examples</h2>
          <div className="flex flex-wrap gap-2">
            {examples.length > 0 && (
              <Button variant="secondary" onClick={() => setWorksheetOpen("examples")}><FileDown size={16} aria-hidden />Download worked solutions</Button>
            )}
            {(canSuggest || suggesting) && (
              <Button variant="secondary" disabled={suggesting || busy || !exampleRoom} onClick={() => void suggestExamples()}>
                {suggesting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
                {suggesting ? "Generating examples…" : "Generate worked examples"}
              </Button>
            )}
            {topics.some(({ item }) => !item.exampleSkipped) && (
              <Button variant="ghost" disabled={suggesting || busy || !exampleRoom} aria-expanded={exampleCustomization?.topicId === null}
                onClick={() => toggleExampleCustomization(null)}>Customize for the lesson</Button>
            )}
          </div>
        </div>
        {exampleOptions(null)}
        {examples.length > 0 ? (
<Card className="mt-3 p-4"><details className="group">
            <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-2 rounded-[7px] px-2 t-small font-medium text-blue hover:bg-raised [&::-webkit-details-marker]:hidden">
              <ChevronDown size={15} className="group-open:rotate-180" aria-hidden />
              Review {examples.length} worked example{examples.length === 1 ? "" : "s"}
            </summary>
            <ol className="mt-2 grid gap-2">
              {topics.flatMap(({ examples }) => examples.map((example, index) => itemCard(example, index)))}
            </ol>
          </details></Card>
        ) : <p className="mt-2 t-small text-fg2">
          {topics.length ? "No worked examples yet. You can add one from a topic card." : "No worked examples in this lesson."}
        </p>}
      </section>

      <section id="lesson-problems" aria-labelledby="lesson-problems-heading" className="mt-6 scroll-mt-20 md:scroll-mt-32">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="lesson-problems-heading" className="t-h2">Additional problems</h2>
          {problems.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {(missingSolutions.length > 0 || solvingProblems) && (
                <Button variant="secondary" disabled={busy} onClick={() => void act(() => solveMissing(missingSolutions))}>
                  Solve missing problems
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={() => setWorksheetOpen("problems")}>
                <FileDown size={16} aria-hidden />Download additional problems
              </Button>
            </div>
          )}
        </div>
        {solvingProblems && (
          <p role="status" className="mt-2 flex items-center gap-2 t-small text-fg2"><Loader2 size={16} className="animate-spin" aria-hidden />Generating step-by-step solutions…</p>
        )}
        <Card className="mt-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-medium">Add problems</h3>
            <span className="t-small text-fg2">From a worksheet, problem sheet or book exercise: PDF, photo, Word or text. Up to 20 problems per file.</span>
            <span className="flex-1" />
            <input ref={fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md" className="hidden" onChange={(e) => void extract(e.target.files)} />
            <Button variant="secondary" disabled={!!extracting} onClick={() => fileRef.current?.click()}>{extracting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Upload size={16} aria-hidden />}Upload file</Button>
          </div>
          <div className="mt-3 flex gap-2">
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={2} placeholder="…or paste problems here" aria-label="Paste problems" className="flex-1 min-w-0 rounded-[7px] border border-subtle bg-surface p-2 t-small" />
            <Button variant="secondary" disabled={!paste.trim() || !!extracting} onClick={() => void extract(null, paste)}>Read</Button>
          </div>
          {extracting && <p role="status" className="mt-2 t-small text-fg2">Reading {extracting}…</p>}
          {drafts && (
            <div className="mt-4 flex flex-col gap-2">
              <p className="t-small text-fg2" role="status">Found {drafts.length} problem{drafts.length === 1 ? "" : "s"}. Untick any you don&apos;t want, then add them.</p>
              {drafts.map((d, i) => (
                <label key={i} className="flex gap-3 items-start rounded-[8px] border border-subtle p-3">
                  <input type="checkbox" checked={d.keep} onChange={() => setDrafts(drafts.map((x, j) => (j === i ? { ...x, keep: !x.keep } : x)))} className="mt-1 size-4" />
                  <span className="flex-1 min-w-0">
                    <MathText text={d.text} previewLines={3} />
                    {d.answer && <span className="block t-small text-fg2 mt-1">Answer: {d.answer}</span>}
                  </span>
                </label>
              ))}
              <div className="flex gap-2">
                <Button disabled={busy || !drafts.some((d) => d.keep)} onClick={addDrafts}>
                  Add {drafts.filter((d) => d.keep).length} to lesson
                </Button>
                <Button variant="ghost" onClick={() => setDrafts(null)}>Discard</Button>
              </div>
            </div>
          )}
        </Card>
        {problems.length > 0 && (
<Card className="mt-3 p-4"><details className="group">
            <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-2 rounded-[7px] px-2 t-small font-medium text-blue hover:bg-raised [&::-webkit-details-marker]:hidden">
              <ChevronDown size={15} className="group-open:rotate-180" aria-hidden />
              Review {problems.length} problem{problems.length === 1 ? "" : "s"}
            </summary>
            <ol className="mt-2 grid gap-2">
              {problems.map(({ item }) => itemCard(item, outline.indexOf(item)))}
            </ol>
          </details></Card>
        )}
      </section>

      <section id="lesson-settings" aria-labelledby="lesson-settings-heading" className="mt-6 scroll-mt-20 md:scroll-mt-32">
        <h2 id="lesson-settings-heading" className="t-h2">Sharing</h2>
        <StudentTicket title={lesson.title} meta={`${lessonLevel(lesson.board, lesson.grade)} · ${subjectLabel(lesson.subject)}`}
          url={shareUrl} ready={visibleVideos} total={videos.length} busy={busy}
          onCopy={() => { void navigator.clipboard.writeText(shareUrl); setNotice("Lesson link copied. It includes finished videos and published exercises."); }}
          onStop={() => void act(() => api(`/api/lessons/${id}/share`, "POST", { on: false }), () => setNotice("Playback link disabled. Assignments are unchanged."))}
          onShare={() => void act(() => api(`/api/lessons/${id}/share`, "POST", { on: true }), () => setNotice("Sharing is on. Copy the playback link to send it."))} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="t-small text-fg2">
            Available to students with access · {visibleVideos} lesson videos · {publishedExercises} published exercises · {visibleSolutions} video solutions
          </p>
          {canPresent && <ButtonLink variant="secondary" href={`/lessons/${id}/present?preview=student`}>Preview as student</ButtonLink>}
        </div>
        <p className="mt-2 t-small text-fg2">Assignments work independently of the playback link. Students can open published exercises while videos are being made.</p>
        <AssignStudents key={`assign-${id}`} lessonId={id} />
        <StudentInvites key={id} lessonId={id} />
      </section>
    </div>
  );
}

function Status({ it }: { it: Item }) {
  if (it.status === "done") return <span className="flex items-center gap-1 text-green"><Check size={13} />{it.cached ? "Ready (reused)" : "Ready"}</span>;
  if (it.status === "running") return <span className="flex items-center gap-1 text-blue"><Loader2 size={13} className="animate-spin" />{stageLine(it.stage)}</span>;
  if (it.status === "paused") return <span className="text-yellow">Paused</span>;
  if (it.status === "failed") return <span className="text-red">Failed</span>;
  return <span className="text-fg2">Not made yet</span>;
}

function TextBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button aria-label={label} title={label} onClick={onClick} className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-[7px] t-small font-medium text-fg2 hover:text-fg hover:bg-raised">{children}</button>;
}

function EditItem({ it, mode, disabled, onSave, onCancel }: { it?: Item; mode: "edit" | "replace" | "add"; disabled: boolean; onSave: (b: ItemEdits) => void; onCancel: () => void }) {
  const [text, setText] = useState(mode === "edit" ? it?.text ?? "" : "");
  const [answer, setAnswer] = useState(mode === "edit" ? it?.answer ?? "" : "");
  const [solution, setSolution] = useState(mode === "edit" ? it?.solution ?? "" : "");
  const [removeFigure, setRemoveFigure] = useState(false);
  const [description, setDescription] = useState(it?.exerciseFigure?.description ?? "");
  const figure = it?.exerciseFigure;
  const exerciseFigure = removeFigure ? null
    : figure && description.trim() !== figure.description ? { ...figure, description: description.trim() } : undefined;
  const f = "w-full rounded-[7px] border border-subtle bg-surface p-2 t-small";
  return (
    <div className="mt-2 flex flex-col gap-2">
      <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={60000} rows={4} placeholder="Write or paste a question" className={f} aria-label="Problem" />
      {figure && (
        <>
          {!removeFigure && (
            <>
              <ExerciseDiagram figure={figure} />
              <label className="t-small">Figure description
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={1000} className={`${f} mt-1`} />
              </label>
            </>
          )}
          <label className="flex items-center gap-2 t-small">
            <input type="checkbox" checked={removeFigure} onChange={(e) => setRemoveFigure(e.target.checked)} />
            Remove figure
          </label>
        </>
      )}
      <input value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="Answer key" placeholder="Answer key (optional)" className={`${f} h-9`} />
      <textarea value={solution} onChange={(e) => setSolution(e.target.value)} aria-label="Worked solution" rows={2} placeholder="Worked solution to follow (optional)" className={f} />
      {it?.status === "done" && <p className="t-small text-fg3">Generate a new video after changing the question or its solution.</p>}
      <div className="flex gap-2"><Button onClick={() => onSave({ text, answer, solution, exerciseFigure })} disabled={disabled || !text.trim() || (!!figure && !removeFigure && !description.trim())}>{mode === "add" ? "Add example" : "Save"}</Button><Button variant="ghost" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}

/** Which question of the teacher's material this is. */
function BookNote({ source }: { source: SourceRef }) {
  const number = source.label.match(/^\(?(\d+)[.)]*$/)?.[1];
  return (
    <p className="mt-1 flex items-start gap-1.5 t-small text-fg2">
      <BookOpen size={14} className="mt-0.5 shrink-0" aria-hidden /><span>From {[source.name, source.heading, number ? `question ${number}` : source.heading.includes(source.label) ? "" : source.label, pageLabel(source)].filter(Boolean).join(", ")}</span>
    </p>
  );
}

/** Where the lesson's material teaches this topic, or a flag that it doesn't. */
function SourceNote({ match, question }: { match: NonNullable<Item["sourceMatch"]>; question: boolean }) {
  if (!match.covered) {
    return <p className="mt-1 flex items-start gap-1.5 t-small text-yellow"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /><span>Not in this material.<span className="text-fg2"> {question ? "The solution uses its style and notation." : "If you generate it, AI supplies the content in the material’s style."}</span></span></p>;
  }
  const [first, ...more] = match.sections;
  if (!first) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 t-small text-fg2" title={match.sections.map((s) => [s.heading, pageLabel(s)].filter(Boolean).join(", ")).join("\n")}>
      <BookOpen size={14} className="mt-0.5 shrink-0" aria-hidden /><span>{[first.heading, pageLabel(first)].filter(Boolean).join(", ")}{more.length ? ` and ${more.length} more` : ""}</span>
    </p>
  );
}
