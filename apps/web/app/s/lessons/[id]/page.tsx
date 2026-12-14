import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { MarkSeen } from "./MarkSeen";
import { SharedPlayer } from "@/app/l/[token]/SharedPlayer";
import { boardLabel, subjectLabel } from "@/lib/labels";
import { sharedLesson } from "@/lib/server/lessons";
import { accountLessonToken } from "@/lib/studentLinks";

export const metadata = { title: "Lesson" };

/** A lesson saved to the signed-in student's account. Same player and APIs as invite links, keyed by the account. */
export default async function StudentLesson({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const [{ id }, { step }] = await Promise.all([params, searchParams]);
  const token = accountLessonToken(id);
  const l = await sharedLesson(token).catch(() => null);
  if (!l) notFound();
  return (
    <div>
      <MarkSeen lessonId={l.id} />
      <Link href="/s/lessons" className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg"><ArrowLeft size={16} aria-hidden />My lessons</Link>
      <p className="mt-3 t-small text-fg2">{boardLabel(l.board)} Class {l.grade} · {subjectLabel(l.subject)} · {l.chapterName}</p>
      {l.steps.length
        ? <SharedPlayer key={token} token={token} title={l.title} steps={l.steps} hasTutor={l.hasTutor} initialStep={typeof step === "string" ? step : undefined} />
        : <><h1 className="t-h1 mt-2">{l.title}</h1><p className="mt-6 text-fg2">Videos and exercises will appear here when your teacher makes them available.</p></>}
    </div>
  );
}
