import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpenCheck, CheckCircle2, ChevronRight } from "lucide-react";
import { VineNode, vineListClass, VineSummary } from "@/components/ChapterVine";
import { Breadcrumbs, ButtonLink } from "@/components/ui";
import { currentUserFromCookies } from "@/lib/server/auth";
import { chapterView } from "@/lib/server/study";
import { studyPath, type UnitView } from "@/lib/study";

export const metadata = { title: "Study" };
type Params = { track: string; subject: string; chapter: string };

/** What a topic's row says about it. Only facts the student can act on. */
function note(u: UnitView) {
  if (u.watched) return "Watched";
  if (u.percent > 0) return `${u.percent}% watched`;
  return { running: "Being made", paused: "Paused", failed: "Didn’t finish", done: "Ready to watch", cached: "Ready to watch", idle: "" }[u.status];
}

function UnitLink({ u, href, main }: { u: UnitView; href: string; main?: boolean }) {
  return (
    <Link href={href} className="flex min-h-11 items-center gap-3 px-4 py-2 hover:bg-raised">
      <span className={`min-w-0 flex-1 ${main ? "font-medium" : "t-small text-fg2"}`}>{u.name}</span>
      {u.practice && <span className="t-caption tabular-nums text-fg2">{u.practice.total ? `${u.practice.correct}/${u.practice.total} right` : "Practised"}</span>}
      <span className={`flex items-center gap-1 t-caption ${u.watched ? "text-teal" : "text-fg2"}`}>{u.watched && <CheckCircle2 size={14} aria-hidden />}{note(u)}</span>
      <ChevronRight size={16} className="shrink-0 text-fg3" aria-hidden />
    </Link>
  );
}

/** One chapter: its topics on the vine, and the next one to study. */
export default async function StudyChapterPage({ params }: { params: Promise<Params> }) {
  const p = await params;
  const [track, subject, chapter] = [p.track, p.subject, p.chapter].map(decodeURIComponent);
  const user = (await currentUserFromCookies())!;
  const view = await chapterView(user, track, subject, chapter);
  if (!view) notFound();
  const { topics } = view;
  const done = topics.filter((t) => t.done).length;
  const next = topics.find((t) => !t.done);
  const nextUnit = next && (next.unit ?? next.subs.find((s) => !s.watched));
  const base = studyPath(track, subject, chapter);
  const started = topics.some((t) => [t.unit, ...t.subs].some((u) => u && (u.watched || u.percent > 0 || u.practice)));

  return (
    <div className="mx-auto w-full max-w-[920px]">
      <Breadcrumbs items={[{ label: "Study", href: "/s/study" }, { label: view.track.label, href: `/s/study?track=${encodeURIComponent(track)}` }, { label: view.subject.label, href: `/s/study?track=${encodeURIComponent(track)}&subject=${encodeURIComponent(subject)}` }, { label: view.chapter.name }]} />
      <header data-tour="chapter" className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="t-h1">{view.chapter.name}</h1>
          <p className="mt-1 t-small text-fg2">{done} of {topics.length} topics done{view.chapter.formative ? " · Not in the board exam" : ""}</p>
        </div>
        {nextUnit && <ButtonLink href={`${base}/${encodeURIComponent(nextUnit.key)}`}>{started ? "Continue" : "Start"}: <span className="max-w-60 truncate">{nextUnit.name}</span></ButtonLink>}
      </header>
      {!view.track.exam && view.fromTeacher.length > 0 && (
        <ul className="mt-5 grid gap-2">
          {view.fromTeacher.map((l) => (
            <li key={l.id} className="min-w-0"><Link href={`/s/lessons/${l.id}`} className="flex items-center gap-3 rounded-[16px] border border-subtle bg-surface p-4 hover:bg-raised">
              <BookOpenCheck size={20} strokeWidth={1.75} className="shrink-0 text-blue" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block t-caption text-fg2">From {l.teacher ?? "your teacher"}</span><span className="block truncate font-medium">{l.title}</span></span>
              <ChevronRight size={16} className="shrink-0 text-fg3" aria-hidden />
            </Link></li>
          ))}
        </ul>
      )}
      <div className="mt-8 flex items-center justify-between gap-3"><h2 className="t-h2">Topics</h2><VineSummary done={done} total={topics.length} running={0} /></div>
      <ol className={`mt-3 flex flex-col gap-2 ${vineListClass}`}>
        {topics.map((t, i) => (
          <li key={t.key} className="relative">
            <VineNode status={t.done ? "done" : "idle"} last={i === topics.length - 1} />
            <div className="overflow-hidden rounded-[16px] border border-subtle bg-surface">
              {t.unit ? <UnitLink u={t.unit} main href={`${base}/${encodeURIComponent(t.unit.key)}`} /> : <p className="px-4 pt-3 font-medium">{t.name}</p>}
              {t.subs.length > 0 && (
                <details className="group border-t border-subtle" open={!t.done && t === next}>
                  <summary className="flex min-h-11 cursor-pointer items-center px-4 t-small font-medium text-blue">Go deeper · {t.subs.length} {t.subs.length === 1 ? "subtopic" : "subtopics"}</summary>
                  <ul className="pb-2">{t.subs.map((s) => <li key={s.key}><UnitLink u={s} href={`${base}/${encodeURIComponent(s.key)}`} /></li>)}</ul>
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
