import { notFound } from "next/navigation";
import { sharedLesson } from "@/lib/server/lessons";
import { SharedPlayer } from "./SharedPlayer";
import { boardLabel, subjectLabel } from "@/lib/labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lesson" };


/** Student view of a shared lesson: read-only, no sign-in, finished videos only. */
export default async function SharedLesson({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const l = await sharedLesson(token).catch(() => null);
  if (!l) notFound();
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 md:px-8 py-6 md:py-10">
      <p className="t-small text-fg2">{boardLabel(l.board)} Class {l.grade} · {subjectLabel(l.subject)} · {l.chapterName}</p>
      {l.items.length ? <SharedPlayer token={token} title={l.title} items={l.items.map((x) => ({ ...x, status: "done" }))} />
        : <><h1 className="t-h1 mt-2">{l.title}</h1><p className="mt-6 text-fg2">Your teacher hasn&apos;t finished any videos in this lesson yet. Check back later.</p></>}
    </div>
  );
}
