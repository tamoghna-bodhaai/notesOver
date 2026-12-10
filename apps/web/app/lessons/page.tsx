import { LessonList } from "@/components/LessonList";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Lessons" };

export default function Lessons() {
  return (
    <>
      <PageHeader title="Lessons" subtitle="Build a lesson from one syllabus chapter and generate explanation videos for its topics and worksheet problems." />
      <LessonList />
    </>
  );
}
