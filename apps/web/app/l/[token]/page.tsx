import { notFound } from "next/navigation";
import { sharedLesson } from "@/lib/server/lessons";
import { SharedPlayer } from "./SharedPlayer";
import { boardLabel, subjectLabel } from "@/lib/labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lesson", referrer: "no-referrer" as const, robots: { index: false, follow: false } };


/** Student view of a shared lesson or individual tutor invite. */
export default async function SharedLesson({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const l = await sharedLesson(token).catch(() => null);
  if (!l) notFound();
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 md:px-8 py-6 md:py-10">
      <p className="t-small text-fg2">{boardLabel(l.board)} Class {l.grade} · {subjectLabel(l.subject)} · {l.chapterName}</p>
      {l.hasTutor && <p className="t-small text-fg2 mt-1">Keep this link private. Open it on another device to access your tutor conversations.</p>}
      {l.steps.length ? <SharedPlayer key={token} token={token} title={l.title} steps={l.steps} hasTutor={l.hasTutor} />
        : <><h1 className="t-h1 mt-2">{l.title}</h1><p className="mt-6 text-fg2">Videos and exercises will appear here when your teacher makes them available.</p></>}
    </div>
  );
}
