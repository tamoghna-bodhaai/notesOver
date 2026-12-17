"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { ButtonLink, EmptyState, timeAgo } from "@/components/ui";
import { lessonLevel, subjectLabel } from "@/lib/labels";
import { LeafMeter } from "@/components/LeafMeter";

type LessonRow = {
  id: string;
  title: string;
  board: string;
  grade: number;
  subject: string;
  items: number;
  ready: number;
  exercises: number;
  publishedExercises: number;
  updatedAt: number;
};

const RECENT_LIMIT = 4;

const isDraft = (lesson: LessonRow) => !lesson.items || lesson.ready < lesson.items;

export function LessonList({ recent = false }: { recent?: boolean }) {
  const [rows, setRows] = useState<LessonRow[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/lessons", { signal: request.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Couldn't load your lessons.");
        setRows(data.lessons);
      })
      .catch((failure: unknown) => {
        if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : "Couldn't load your lessons.");
      });
    return () => request.abort();
  }, [attempt]);

  if (error) return (
    <div className="flex flex-wrap items-center gap-3 t-small">
      <p role="alert" className="text-red">{error}</p>
      <button type="button" className="text-blue font-medium hover:underline" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Try again</button>
    </div>
  );
  if (!rows) return <p role="status" className="t-small text-fg2">Loading lessons…</p>;
  if (!rows.length) return <EmptyState title="No lessons yet" body="Pick a chapter from the syllabus, tick what to cover, then add problems from your worksheets."
    cta={recent ? undefined : <ButtonLink href="/lessons/new">Create your first lesson</ButtonLink>} />;
  if (!recent) return <LessonRows rows={rows} />;

  const drafts = rows.filter(isDraft).slice(0, RECENT_LIMIT);
  const ready = rows.filter((lesson) => !isDraft(lesson)).slice(0, RECENT_LIMIT);
  return (
    <div className="space-y-7">
      <section aria-labelledby="draft-lessons">
        <h3 id="draft-lessons" className="mb-2.5 font-medium">In progress</h3>
        {drafts.length ? <LessonRows rows={drafts} /> : <p className="t-small text-fg2">Nothing in progress.</p>}
      </section>
      <section aria-labelledby="recent-lessons">
        <h3 id="recent-lessons" className="mb-2.5 font-medium">Ready to teach</h3>
        {ready.length ? <LessonRows rows={ready} /> : <p className="t-small text-fg2">A lesson moves here once every video in it is ready.</p>}
      </section>
    </div>
  );
}

function LessonRows({ rows }: { rows: LessonRow[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((lesson) => (
        <li key={lesson.id}>
          <Link href={`/lessons/${lesson.id}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] border border-subtle bg-surface px-4 py-3.5 hover:bg-raised transition-colors">
            <div className="min-w-0 grow basis-60">
              <p className="font-medium break-words">{lesson.title}</p>
              <p className="mt-0.5 t-small text-fg2">
                {lessonLevel(lesson.board, lesson.grade)} · {subjectLabel(lesson.subject)} ·{" "}
                {lesson.items ? `${lesson.ready} of ${lesson.items} lesson videos ready` : "No videos yet"} · edited {timeAgo(lesson.updatedAt)}
              </p>
              {lesson.exercises > 0 && (
                <p className="mt-0.5 t-small text-fg2">{lesson.publishedExercises} of {lesson.exercises} exercises published</p>
              )}
            </div>
            <LeafMeter ready={lesson.ready} total={lesson.items} className="py-1" />
            <span className="inline-flex items-center gap-1.5 t-small font-medium text-blue">
              {isDraft(lesson) ? "Continue" : "Open"} <ArrowRight size={15} aria-hidden />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
