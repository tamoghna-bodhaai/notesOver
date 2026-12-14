import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Breadcrumbs } from "@/components/ui";
import { currentUserFromCookies } from "@/lib/server/auth";
import { unitPage } from "@/lib/server/study";
import { studyPath } from "@/lib/study";
import { TopicStudy } from "./TopicStudy";

export const metadata = { title: "Study" };

/** One topic: watch it, see an example, practise. */
export default async function StudyTopicPage({ params }: { params: Promise<{ track: string; subject: string; chapter: string; topic: string }> }) {
  const p = await params;
  const [track, subject, chapter, topic] = [p.track, p.subject, p.chapter, p.topic].map(decodeURIComponent);
  const user = (await currentUserFromCookies())!;
  const page = await unitPage(user, track, subject, chapter, topic);
  if (!page) notFound();
  const base = studyPath(track, subject, chapter);
  return (
    <div className="mx-auto w-full max-w-[920px]">
      <Breadcrumbs items={[{ label: page.track.label, href: `/s/study?track=${encodeURIComponent(track)}` }, { label: page.subject.label, href: `/s/study?track=${encodeURIComponent(track)}&subject=${encodeURIComponent(subject)}` }, { label: page.chapter.name, href: base }, { label: page.unit.name }]} />
      <header className="mt-4">
        {page.unit.within && <p className="t-small text-fg2">{page.unit.within}</p>}
        <h1 className="t-h1">{page.unit.name}</h1>
      </header>
      <TopicStudy key={topic} page={page} where={{ track, subject, chapter, unit: topic }} />
      {page.next && (
        <Link href={`${base}/${encodeURIComponent(page.next.key)}`} className="mt-10 flex items-center justify-between gap-4 rounded-[16px] border border-subtle bg-surface p-4 hover:bg-raised">
          <span className="min-w-0"><span className="block t-caption text-fg2">Next topic</span><span className="block font-medium">{page.next.name}</span></span>
          <ArrowRight size={18} className="shrink-0 text-fg3" aria-hidden />
        </Link>
      )}
    </div>
  );
}
