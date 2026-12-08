import { Plus } from "lucide-react";
import { LessonList } from "@/components/LessonList";
import { ButtonLink, PageHeader } from "@/components/ui";

export const metadata = { title: "Lessons" };

export default function Lessons() {
  return (
    <>
      <PageHeader title="Lessons" subtitle="Each lesson covers one syllabus chapter: topic intros, concept visuals and a solution video for every worksheet problem."
        action={<ButtonLink href="/lessons/new"><Plus size={18} aria-hidden />Create lesson</ButtonLink>} />
      <LessonList />
    </>
  );
}
