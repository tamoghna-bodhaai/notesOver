"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { ExamPicker } from "./ExamPicker";

/** Switch between the school syllabus and each exam, and change the exams. */
export function Tracks({ tracks, current, exams, ask }: { tracks: { id: string; label: string }[]; current: string | null; exams: string[]; /** The exam question hasn't been answered yet. */ ask: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <nav aria-label="What you’re studying for" className="contents">
          {tracks.map((t) => (
            <Link key={t.id} href={`/s/study?track=${encodeURIComponent(t.id)}`} aria-current={t.id === current ? "page" : undefined}
              className={`inline-flex h-11 md:h-9 items-center rounded-full border px-4 t-small font-medium transition-colors ${t.id === current ? "border-transparent bg-chip text-on-chip" : "border-subtle bg-surface text-fg2 hover:border-fg3 hover:text-fg"}`}>{t.label}</Link>
          ))}
        </nav>
        {!ask && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex h-11 md:h-9 items-center gap-1.5 rounded-full px-3 t-small font-medium text-blue hover:bg-raised">
            {exams.length ? <SlidersHorizontal size={15} aria-hidden /> : <Plus size={16} aria-hidden />}{exams.length ? "Change exams" : "Add an exam"}
          </button>
        )}
      </div>
      {(ask || editing) && <div className="mt-5"><ExamPicker key={exams.join()} current={exams} first={ask} onClose={() => setEditing(false)} /></div>}
    </>
  );
}
