import { subjectsFor, getSyllabus, type BoardId } from "@xplain/curriculum";
import { boardLabel } from "@/lib/labels";
import { currentUserFromCookies } from "@/lib/server/auth";
import { listTeachers } from "@/lib/server/enrollments";
import { isEnrolled, listStudentLessons, newLessons } from "@/lib/server/studentHome";
import { ExplainHome } from "./ExplainHome";
import { nextLesson, Resume } from "./Resume";
import { FromTeachers } from "./FromTeachers";
import { ContinueStudy } from "./ContinueStudy";
import { lastStudied } from "@/lib/server/study";

export const metadata = { title: "Home" };

/** Starter questions from the student's own syllabus: four chapters spread over their subjects, a different set each day. */
function starters(board: string | null, grade: number) {
  const b: BoardId = board === "cisce" ? "cisce" : "cbse";
  const day = Math.floor(Date.now() / 86_400_000);
  const subjects = subjectsFor(b, grade).map((subject) =>
    (getSyllabus(b, grade, subject)?.units ?? []).flatMap((u) => u.chapters).filter((c) => c.assessment !== "practical").map((c) => c.name)).filter((c) => c.length);
  const names = Array.from({ length: subjects.length ? 4 : 0 }, (_, i) => {
    const chapters = subjects[i % subjects.length];
    return chapters[(day + Math.floor(i / subjects.length) * 5) % chapters.length];
  });
  return [...new Set(names)];
}

/** Student home: quick explanation, progress and history. Requests and new lessons from teachers sit on top when there are any. */
export default async function StudentHome() {
  const user = (await currentUserFromCookies())!;
  const [teachers, fresh, lessons, enrolled, studied] = await Promise.all([listTeachers(user.id), newLessons(user.id), listStudentLessons(user.id), isEnrolled(user.id), lastStudied(user)]);
  const resume = nextLesson(lessons);
  const sum = (pick: (l: (typeof lessons)[number]) => number) => lessons.reduce((n, l) => n + pick(l), 0);
  const grade = user.grades?.[0];
  return (
    <div className="mx-auto w-full max-w-[920px]">
      <FromTeachers requests={teachers.filter((t) => t.status === "pending").map((t) => ({ id: t.id, name: t.name ?? "A teacher" }))}
        lessons={fresh.map((l) => ({ id: l.id, title: l.title, teacher: l.teacher, where: `${boardLabel(l.board)} Class ${l.grade}` }))} />
      <ExplainHome first={user.name?.split(" ")[0] ?? ""}
        level={grade ? `${user.board && user.board !== "other" ? `${boardLabel(user.board)} ` : ""}Class ${grade}` : null}
        starters={starters(user.board, grade ?? 10)}
        progress={enrolled ? { lessons: lessons.length, finished: lessons.filter((l) => l.finished).length, questions: sum((l) => l.questions), answered: sum((l) => l.answered) } : null}>
        <ContinueStudy chapter={studied} />
        {/* A lesson not opened yet is already at the top of the page. */}
        {resume && !resume.isNew && <Resume lesson={resume} />}
      </ExplainHome>
    </div>
  );
}
