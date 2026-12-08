import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { LessonList } from "@/components/LessonList";
import { ButtonLink } from "@/components/ui";

export const metadata = { title: "Home" };

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-[880px] pb-12">
      <header className="pt-6 md:pt-10">
        <h1 className="t-hero">Plan your next lesson</h1>
        <div className="mt-5 flex flex-wrap gap-3">
          <ButtonLink href="/lessons/new"><Plus size={18} aria-hidden />Create lesson</ButtonLink>
          <ButtonLink href="/topics" variant="secondary"><BookOpen size={18} aria-hidden />Browse syllabus</ButtonLink>
        </div>
      </header>

      <div className="mt-9 border-t border-subtle pt-6">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="t-h2">Your lessons</h2>
          <Link href="/lessons" className="t-small font-medium text-blue hover:underline">View all lessons</Link>
        </div>
        <LessonList recent />
      </div>
    </div>
  );
}
