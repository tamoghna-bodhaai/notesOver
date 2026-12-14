import Link from "next/link";
import { ArrowRight, PlayCircle } from "lucide-react";
import { subjectLabel } from "@/lib/labels";
import type { StudentLessonCard } from "@/lib/server/studentHome";

export function Meter({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
      <div className={`h-full rounded-full ${percent === 100 ? "bg-teal" : "bg-blue"}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The lesson to open next: the one in progress, else the first unfinished one. */
export const nextLesson = (lessons: StudentLessonCard[]) => lessons.find((l) => l.touched && !l.finished) ?? lessons.find((l) => !l.finished);

export function Resume({ lesson: l }: { lesson: StudentLessonCard }) {
  return (
    <section aria-labelledby="resume-h">
      <h2 id="resume-h" className="t-small font-medium text-fg2">{l.touched ? "Continue where you left off" : "Start here"}</h2>
      <Link href={`/s/lessons/${l.id}`} className="mt-2 flex items-center gap-4 rounded-[14px] border border-subtle bg-surface p-4 sm:p-5 hover:border-strong">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blue/10 text-blue"><PlayCircle size={24} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block t-h3 text-fg truncate">{l.title}</span>
          <span className="block t-small text-fg2 truncate">{l.resumeTitle ? `Next: ${l.resumeTitle}` : `${subjectLabel(l.subject)} · ${l.chapterName}`}</span>
          <span className="mt-2 block max-w-80"><Meter percent={l.percent} label={`${l.percent}% complete`} /></span>
        </span>
        <ArrowRight size={18} className="shrink-0 text-fg3" aria-hidden />
      </Link>
    </section>
  );
}
