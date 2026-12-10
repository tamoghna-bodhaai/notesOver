import Link from "next/link";
import { ArrowRight, CheckCircle2, MessageCircleQuestion, PlayCircle } from "lucide-react";
import { Card } from "@/components/ui";
import { boardLabel, subjectLabel } from "@/lib/labels";
import { currentUserFromCookies } from "@/lib/server/auth";
import { listStudentDoubts, listStudentLessons, type StudentLessonCard } from "@/lib/server/studentHome";

export const metadata = { title: "My lessons" };

function Meter({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
      <div className={`h-full rounded-full ${percent === 100 ? "bg-teal" : "bg-blue"}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

function LessonCard({ l }: { l: StudentLessonCard }) {
  const parts = [l.videos && `${l.watched}/${l.videos} videos`, l.questions && `${l.answered}/${l.questions} questions`].filter(Boolean);
  return (
    <Link href={`/s/lessons/${l.id}`} className="group block rounded-[14px] focus-visible:outline-2 focus-visible:outline-blue">
      <Card className="h-full p-4 transition-colors group-hover:border-strong">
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

export default async function StudentHome() {
  const user = (await currentUserFromCookies())!;
  const [lessons, doubts] = await Promise.all([listStudentLessons(user.id), listStudentDoubts(user.id, 3)]);
  const resume = lessons.filter((l) => l.touched && !l.finished)[0] ?? lessons.find((l) => !l.finished);
  const bySubject = new Map<string, StudentLessonCard[]>();
  for (const l of lessons) bySubject.set(l.subject, [...(bySubject.get(l.subject) ?? []), l]);
  const done = lessons.filter((l) => l.finished).length;
  const first = user.name?.split(" ")[0];

  return (
    <div className="space-y-10">
      <header>
        <h1 className="t-hero">{first ? `Hi ${first}` : "Your lessons"}</h1>
        <p className="mt-2 text-fg2">
          {lessons.length ? `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"} from your teachers · ${done} finished` : "Lessons your teachers share with you will show up here."}
        </p>
      </header>

      {!lessons.length && (
        <Card className="p-6">
          <h2 className="t-h2">No lessons yet</h2>
          <p className="mt-2 text-fg2">Ask your teacher for your personal lesson link. Open it while signed in and choose <strong>Save to my account</strong>. The lesson will then stay here.</p>
        </Card>
      )}

      {resume && (
        <section aria-labelledby="resume-h">
          <h2 id="resume-h" className="t-small font-medium text-fg2">{resume.touched ? "Continue where you left off" : "Start here"}</h2>
          <Link href={`/s/lessons/${resume.id}`} className="mt-2 flex items-center gap-4 rounded-[14px] border border-subtle bg-surface p-4 sm:p-5 hover:border-strong">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blue/10 text-blue"><PlayCircle size={24} aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block t-h3 text-fg truncate">{resume.title}</span>
              <span className="block t-small text-fg2 truncate">{resume.resumeTitle ? `Next: ${resume.resumeTitle}` : `${subjectLabel(resume.subject)} · ${resume.chapterName}`}</span>
              <span className="mt-2 block max-w-80"><Meter percent={resume.percent} label={`${resume.percent}% complete`} /></span>
            </span>
            <ArrowRight size={18} className="shrink-0 text-fg3" aria-hidden />
          </Link>
        </section>
      )}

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
