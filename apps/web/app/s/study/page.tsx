import Link from "next/link";
import { BookOpenCheck, ChevronRight } from "lucide-react";
import { LeafMeter } from "@/components/LeafMeter";
import { CoursePicker } from "@/components/CoursePicker";
import { EmptyState } from "@/components/ui";
import { boardLabel, groupSubjects } from "@/lib/labels";
import { currentUserFromCookies } from "@/lib/server/auth";
import { teacherLessons, trackProgress } from "@/lib/server/study";
import { chaptersOf, examTrack, schoolTrack, type StudyTrack } from "@/lib/server/studySyllabus";
import { slug, studyPath } from "@/lib/study";
import { Tracks } from "./Tracks";

export const metadata = { title: "Study" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** The student's own syllabus: school and exams side by side, each with its chapters and progress. */
export default async function Study({ searchParams }: { searchParams: Promise<{ track?: string | string[]; subject?: string | string[] }> }) {
  const [user, q] = [(await currentUserFromCookies())!, await searchParams];
  const school = schoolTrack(user);
  const tracks = [school, ...(user.exams ?? []).map((e) => examTrack(slug(e)))].filter((t): t is StudyTrack => !!t);
  const track = tracks.find((t) => t.id === one(q.track)) ?? tracks[0] ?? null;
  const subject = track?.subjects.find((s) => s.id === one(q.subject)) ?? track?.subjects[0];
  const [progress, fromTeacher] = track && subject
    ? await Promise.all([trackProgress(user.id, track), teacherLessons(user.id, [...new Set(chaptersOf(subject).map((c) => c.lesson.chapterRef))])])
    : [null, []];
  const grade = user.grades?.[0];
  const subjectHref = (id: string) => `/s/study?track=${encodeURIComponent(track!.id)}&subject=${encodeURIComponent(id)}`;
  const totals = (s: StudyTrack["subjects"][number]) => chaptersOf(s).map(progress!).reduce((a, b) => ({ done: a.done + b.done, total: a.total + b.total }), { done: 0, total: 0 });

  return (
    <div className="mx-auto w-full max-w-[920px]">
      <header>
        <h1 className="t-h1">Study</h1>
        <p className="mt-1 text-fg2">Your whole syllabus. Pick a chapter, watch a topic, then practise it.</p>
      </header>
      <div data-tour="tracks"><Tracks tracks={tracks.map(({ id, label }) => ({ id, label }))} current={track?.id ?? null} exams={user.exams ?? []} ask={user.exams === null} /></div>

      {!school && (
        <p className="mt-5 rounded-[16px] border border-subtle bg-surface p-4 t-small text-fg2">
          {grade && user.board
            ? <><strong className="font-medium text-fg">Your school syllabus is coming soon.</strong> We have CBSE and ICSE / ISC for Classes 8 to 12 so far{user.board === "other" ? "" : `, not ${boardLabel(user.board)} Class ${grade}`}. You can still study for an exam here.</>
            : <><strong className="font-medium text-fg">Tell us your board and class</strong> to see your school syllabus. <Link href="/s/account" className="font-medium text-blue hover:underline">Open your account</Link></>}
        </p>
      )}

      {track && subject && progress ? (
        <div data-tour="chapters">
          {/* A school class has up to 20 subjects, too many for tabs. */}
          {!track.exam ? <div className="mt-8"><CoursePicker fields={[{
            label: "Subject", value: subject.id,
            groups: groupSubjects(track.subjects.map((s) => s.id)).map((g) => ({
              label: g.label, options: g.subjects.map((id) => ({ value: id, label: track.subjects.find((s) => s.id === id)!.label, href: subjectHref(id) })),
            })),
          }]} /></div> : track.subjects.length > 1 && (
            <nav aria-label="Subjects" className="mt-8 flex gap-5 overflow-x-auto overflow-y-hidden border-b border-subtle">
              {track.subjects.map((s) => (
                <Link key={s.id} href={subjectHref(s.id)} scroll={false} aria-current={s.id === subject.id ? "page" : undefined}
                  className={`flex min-h-11 shrink-0 items-center border-b-2 t-small font-medium ${s.id === subject.id ? "border-blue text-fg" : "border-transparent text-fg2 hover:text-fg"}`}>{s.label}</Link>
              ))}
            </nav>
          )}
          <section aria-labelledby="subject-h" className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="subject-h" className="t-h2">{subject.label}</h2>
              <p className="t-small tabular-nums text-fg2">{totals(subject).done} of {totals(subject).total} topics done</p>
            </div>
            {subject.draft && <p className="mt-1 t-small text-fg3">Draft topics. Check them against your school’s syllabus. Source: {subject.draft.url
              ? <a href={subject.draft.url} target="_blank" rel="noreferrer" className="underline hover:text-fg2">{subject.draft.title}</a> : subject.draft.title}</p>}
            {track.exam && <p className="mt-1 t-small text-fg3">Our study outline for {track.label}. Check the official syllabus for your year.</p>}
            {track.exam && fromTeacher.map((l) => (
              <Link key={l.id} href={`/s/lessons/${l.id}`} className="mt-3 flex items-center gap-2 t-small font-medium text-blue hover:underline"><BookOpenCheck size={16} aria-hidden />From {l.teacher ?? "your teacher"}: {l.title}</Link>
            ))}
            {subject.groups.map((g, i) => (
              <div key={`${g.name}-${i}`} className="mt-5">
                {(subject.groups.length > 1 || g.marks) && (
                  <h3 className="mb-2 flex items-baseline justify-between gap-3 t-small font-medium text-fg2"><span>{g.name}</span>{g.marks ? <span className="shrink-0 t-caption text-fg3">{g.marks} marks</span> : null}</h3>
                )}
                <ul className="divide-y divide-subtle overflow-hidden rounded-[16px] border border-subtle bg-surface">
                  {g.chapters.map((c) => {
                    const p = progress(c);
                    const taught = !track.exam && fromTeacher.some((l) => l.chapterRef === c.lesson.chapterRef);
                    return (
                      <li key={c.id}>
                        <Link href={studyPath(track.id, subject.id, c.id)} className="flex min-h-14 items-center gap-4 px-4 py-3 hover:bg-raised">
                          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                          <span className="min-w-0 flex-1 basis-52">
                            <span className="font-medium">{c.name}</span>
                            {taught && <span className="ml-2 inline-block rounded-full bg-chip px-2 py-0.5 t-caption text-on-chip">From your teacher</span>}
                            {c.formative && <span className="ml-2 t-caption text-fg3">Not in the board exam</span>}
                          </span>
                          <span className="flex items-center gap-3 t-caption tabular-nums text-fg2"><LeafMeter ready={p.done} total={p.total} />{p.done} of {p.total}<span className="sr-only"> topics done</span></span>
                          </span>
                          <ChevronRight size={16} className="shrink-0 text-fg3" aria-hidden />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      ) : user.exams !== null && <EmptyState title="Add an exam to start studying here." body="You can also ask anything in Quick explanation on your home page." />}
    </div>
  );
}
