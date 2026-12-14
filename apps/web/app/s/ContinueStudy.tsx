import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";
import { LeafMeter } from "@/components/LeafMeter";

/** Back to the chapter studied last, or the way into Study for someone who hasn't started. */
export function ContinueStudy({ chapter }: { chapter: { href: string; name: string; where: string; done: number; total: number } | null }) {
  return (
    <section aria-labelledby="study-h">
      <h3 id="study-h" className="t-small font-medium text-fg2">{chapter ? "Continue studying" : "Study your syllabus"}</h3>
      <Link data-tour="study" href={chapter?.href ?? "/s/study"} className="mt-2 flex items-center gap-4 rounded-[16px] border border-subtle bg-surface p-4 hover:bg-raised sm:p-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blue/10 text-blue"><GraduationCap size={24} strokeWidth={1.75} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{chapter?.name ?? "School and exam topics, one at a time"}</span>
          <span className="block truncate t-small text-fg2">{chapter?.where ?? "Watch, practise and see how far you’ve got"}</span>
          {chapter && <span className="mt-2 flex items-center gap-3 t-caption tabular-nums text-fg2"><LeafMeter ready={chapter.done} total={chapter.total} />{chapter.done} of {chapter.total} topics done</span>}
        </span>
        <ArrowRight size={18} className="shrink-0 text-fg3" aria-hidden />
      </Link>
    </section>
  );
}
