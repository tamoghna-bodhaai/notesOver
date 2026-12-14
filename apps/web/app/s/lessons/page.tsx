import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, MessageCircleQuestion } from "lucide-react";
import { Card } from "@/components/ui";
import { boardLabel, subjectLabel } from "@/lib/labels";
import { currentUserFromCookies } from "@/lib/server/auth";
import { isEnrolled, listStudentDoubts, listStudentLessons, type StudentLessonCard } from "@/lib/server/studentHome";
import { Meter, nextLesson, Resume } from "../Resume";

export const metadata = { title: "My lessons" };

function LessonCard({ l }: { l: StudentLessonCard }) {
  const parts = [l.videos && `${l.watched}/${l.videos} videos`, l.questions && `${l.answered}/${l.questions} questions`].filter(Boolean);
  return (
    <Link href={`/s/lessons/${l.id}`} className="group block rounded-[14px] focus-visible:outline-2 focus-visible:outline-blue">
      <Card className="h-full p-4 transition-colors group-hover:border-strong">
        {l.isNew && <p className="mb-1 t-caption font-medium"><span className="marker">New</span></p>}
        <p className="t-caption text-fg3">{boardLabel(l.board)} Class {l.grade} · {l.chapterName}</p>
        <h3 className="mt-1 t-h3 text-fg">{l.title}</h3>
        <div className="mt-4 flex items-center justify-between gap-3 t-caption text-fg2">
          <span>{parts.length ? parts.join(" · ") : "Nothing published yet"}</span>
          {l.finished ? <span className="inline-flex items-center gap-1 text-teal"><CheckCircle2 size={14} aria-hidden />Done</span> : <span>{l.percent}%</span>}
        </div>
        <div className="mt-2"><Meter percent={l.percent} label={`${l.title}: ${l.percent}% complete`} /></div>
      </Card>
    </Link>
  );
}

/** Lessons from teachers: what's new, where they left off, then everything by subject. */
export default async function StudentLessons() {
  const user = (await currentUserFromCookies())!;
  if (!(await isEnrolled(user.id))) redirect("/s");
  const [lessons, doubts] = await Promise.all([listStudentLessons(user.id), listStudentDoubts(user.id, 3)]);
  const resume = nextLesson(lessons);
  const bySubject = new Map<string, StudentLessonCard[]>();
  for (const l of lessons) bySubject.set(l.subject, [...(bySubject.get(l.subject) ?? []), l]);
  const done = lessons.filter((l) => l.finished).length;

  return (
    <div className="space-y-10">
      <header>
        <h1 className="t-h1">My lessons</h1>
        <p className="mt-2 text-fg2">
          {lessons.length ? `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"} from your teachers · ${done} finished` : "Lessons from your teachers show up here."}
        </p>
      </header>

      {!lessons.length && (
        <Card className="p-6">
          <h2 className="t-h2">No lessons yet</h2>
          <p className="mt-2 text-fg2">When your teacher assigns a lesson, it appears here and you get a notification.</p>
        </Card>
      )}

      {resume && <Resume lesson={resume} />}

      {[...bySubject].map(([subject, list]) => (
        <section key={subject} aria-labelledby={`sub-${subject}`}>
          <h2 id={`sub-${subject}`} className="t-h2">{subjectLabel(subject)}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((l) => <LessonCard key={l.id} l={l} />)}</div>
        </section>
      ))}

      {lessons.length > 0 && (
        <section aria-labelledby="doubts-h">
          <div className="flex items-center justify-between">
            <h2 id="doubts-h" className="t-h2">Recent doubts</h2>
            {doubts.length > 0 && <Link href="/s/doubts" className="t-small text-blue hover:underline">See all</Link>}
          </div>
          {doubts.length ? (
            <ul className="mt-3 space-y-2">
              {doubts.map((d) => {
                const q = d.lines.find((x) => x.who === "you" && x.text)?.text;
                return (
                  <li key={`${d.itemId}-${d.at}`}>
                    <Link href={`/s/lessons/${d.lessonId}?step=${d.itemId}`} className="flex items-start gap-3 rounded-[12px] border border-subtle bg-surface p-3 hover:border-strong">
                      <MessageCircleQuestion size={18} className="mt-0.5 shrink-0 text-purple" aria-hidden />
                      <span className="min-w-0">
                        <span className="block t-small text-fg line-clamp-2">{q ?? "Voice conversation with the tutor"}</span>
                        <span className="block t-caption text-fg3 truncate">{d.lessonTitle} · {d.videoTitle}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-2 t-small text-fg2">Stuck on something in a video? Press <strong>Ask a doubt</strong> under it to talk to the tutor. Your questions are saved here.</p>}
        </section>
      )}
    </div>
  );
}
