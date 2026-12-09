import { Plus } from "lucide-react";
import { LessonList } from "@/components/LessonList";
import { ButtonLink, PageHeader } from "@/components/ui";

export const metadata = { title: "Lessons" };

export default function Lessons() {
  return (
    <>
      <PageHeader title="Lessons" subtitle="Build a lesson from one syllabus chapter and generate explanation videos for its topics and worksheet problems."
        action={<ButtonLink href="/lessons/new"><Plus size={18} aria-hidden />Create lesson</ButtonLink>} />
      <LessonList />
    </>
  );
}
