import { Competitive } from "./Competitive";
import { getCorpus } from "@/lib/server/corpus";
import Link from "next/link";
import { Check, Zap } from "lucide-react";
import { getSyllabus, subjectsFor, normalizeTopics, type BoardId } from "@xplain/curriculum";
import type { ChapterItem } from "@/app/topics/TopicList";
import { CoursePicker } from "./CoursePicker";
import { NewLessonForm } from "./NewLessonForm";
import { Breadcrumbs } from "@/components/ui";
import { currentUserFromCookies } from "@/lib/server/auth";
import { subtopicKey, topicKeys } from "@/lib/lessonOrder";


export const metadata = { title: "Create lesson" };

const BOARDS: { id: BoardId; label: string }[] = [
  { id: "cbse", label: "CBSE" },
  { id: "cisce", label: "ICSE / ISC" },
  { id: "wbbse", label: "West Bengal" },
];
const GRADES = [8, 9, 10, 11, 12];
import { SUBJECT_LABEL } from "@/lib/labels";
const ORDER = Array.from(new Set(["physics", "chemistry", "mathematics", "biology", "science", "physical-science", "life-science", ...Object.keys(SUBJECT_LABEL)]));
/** The subject dropdown's groups. Anything not listed lands in "More", so a new subject is never hidden. */
const SUBJECT_GROUPS: { label: string; ids: string[] }[] = [
  { label: "Science & maths", ids: ["physics", "chemistry", "mathematics", "biology", "science", "physical-science", "life-science"] },
  { label: "Languages", ids: ["english", "english-a", "bengali", "bengali-b", "hindi", "hindi-b", "sanskrit"] },
  { label: "Humanities", ids: ["social-science", "history", "geography", "civics", "political-science", "economics", "psychology", "sociology"] },
  { label: "Commerce", ids: ["accountancy", "business-studies"] },
];
const GROUPED = new Set(SUBJECT_GROUPS.flatMap((g) => g.ids));
type Search = Promise<Record<string, string | string[] | undefined>>;

/** Lesson builder, step 1: the syllabus browser (/topics redirects here), with topics to tick and Quick video per topic. */
export default async function NewLesson({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const one = (k: string) => (Array.isArray(q[k]) ? q[k]![0] : q[k]) as string | undefined;
  // Start on the teacher's own board and first class until they pick another.
  const me = await currentUserFromCookies();
  const requestedBoard = one("board");
  const selectedBoard = requestedBoard === "wbchse" ? "wbbse"
    : BOARDS.find((b) => b.id === requestedBoard)?.id ?? BOARDS.find((b) => b.id === me?.board)?.id ?? "cbse";
  const requestedGrade = Number(one("grade"));
  const grade = GRADES.includes(requestedGrade) ? requestedGrade : me?.grades?.find((g) => GRADES.includes(g)) ?? 10;
  const boardForGrade = (id: BoardId, g: number) =>
    id === "wbbse" && g >= 11 ? "wbchse" : id;
  const board = boardForGrade(selectedBoard, grade);
  const subjects = subjectsFor(board, grade).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const subject = subjects.includes(one("subject") ?? "") ? one("subject")! : subjects[0];
  const syllabus = subject ? getSyllabus(board, grade, subject) : undefined;
  const source = /^[0-9a-f-]{36}$/i.test(one("source") ?? "") ? one("source") : undefined;
  const material = source && me && !one("syllabus") ? await getCorpus(me.id, source).catch(() => null) : null;
  if (source && !one("syllabus") && material?.status !== "ready") return <p>This material isn’t ready or is no longer available. <Link className="text-blue" href="/textbooks">Check textbooks & notes</Link></p>;
  const href = (p: Partial<{ board: BoardId; grade: number; subject: string }>) => {
    const n = { board: selectedBoard, grade, subject, ...p };
    return `/lessons/new?board=${boardForGrade(n.board, n.grade)}&grade=${n.grade}&subject=${n.subject}${source ? `&source=${source}${one("syllabus") ? "&syllabus=1" : ""}` : ""}`;
  };
  const certificate = syllabus?.certificate ?? (board === "cbse" ? "CBSE" : board.toUpperCase());
  const units = (syllabus?.units ?? []).map((u) => ({
    name: u.name,
    marks: u.marks,
    chapters: u.chapters.map((ch): ChapterItem => ({
      id: ch.id, name: ch.name, discipline: ch.discipline, formative: ch.assessment === "formative",
      topics: normalizeTopics(ch.topics),
    })),
  }));
  const chapterId = material ? undefined : one("chapter");
  const unit = units.find((item) => item.chapters.some((ch) => ch.id === chapterId));
  const chapter = unit?.chapters.find((ch) => ch.id === chapterId);
  const topic = chapter?.topics.find((item) => item.name === one("topic"));
  const subtopic = topic?.subtopics.find((name) => name === one("subtopic"));
  const selected = topic && subtopic
    ? { keys: [subtopicKey(topic.name, subtopic)], title: subtopic, openTopic: topic.name }
    : topic && !one("subtopic") ? {
      keys: topicKeys(topic),
      title: topic.name,
      openTopic: topic.name,
    } : undefined;
  const initial = chapter && selected ? { chapterId: chapter.id, ...selected } : undefined;
  const selectedUnits = initial && unit && chapter ? [{ ...unit, chapters: [chapter] }] : units;
  const competitive = one("section") === "competitive";
  function courseLabel(id: string) {
    const label = SUBJECT_LABEL[id] ?? id;
    if (board === "cbse" && grade === 8 && id === "computer-applications")
      return "Computational Thinking & AI";
    if (board === "wbchse" && ["english", "bengali", "hindi"].includes(id))
      return label + (id === "english" ? " B" : " A");
    if (board === "cbse" && grade === 10 && id === "hindi") return "Hindi A";
    if (board === "cbse" && grade >= 11 && ["english", "hindi", "sanskrit"].includes(id))
      return label + " Core";
    return label;
  }
  const subjectLabel = courseLabel(subject);
  const subjectGroups = [
    ...SUBJECT_GROUPS.map((g) => ({ label: g.label, subjects: g.ids.filter((id) => subjects.includes(id)) })),
    { label: "More", subjects: subjects.filter((id) => !GROUPED.has(id)) },
  ].filter((g) => g.subjects.length);
  const picker = <CoursePicker fields={[
    { label: "Board", value: selectedBoard, groups: [{ options: BOARDS.map((b) => ({ value: b.id, label: b.label, href: href({ board: b.id }) })) }] },
    { label: "Class", value: String(grade), groups: [{ options: GRADES.map((g) => ({ value: String(g), label: `Class ${g}`, href: href({ grade: g }) })) }] },
    { label: "Subject", value: subject, groups: subjectGroups.map((g) => ({
      label: g.label, options: g.subjects.map((s) => ({ value: s, label: courseLabel(s), href: href({ subject: s }) })),
    })) },
  ]} />;

  return (
    <div className="w-full max-w-[920px] mx-auto pt-6 md:pt-10 pb-20">
      {initial && <Breadcrumbs className="mb-2" items={[{ label: "All chapters", href: href({}) }, { label: "Create lesson" }]} />}
      <h1 className="t-h1">Create lesson</h1>
      {!initial && !material && <nav aria-label="Lesson type" className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <Chip href={href({})} active={!competitive}>School syllabus</Chip>
        <Chip href="/lessons/new?section=competitive" active={competitive}>Competitive</Chip>
        {!competitive && <Link href="/textbooks" className="t-small text-blue hover:underline sm:ml-auto">Create from a textbook or notes</Link>}
      </nav>}
      {competitive && !initial && !material ? <Competitive /> : <>
      {material ? <div className="mt-3">
        <h2 className="t-h2">{material.name}</h2>
        <p className="t-small text-fg2">Choose topics from your material. Each gets one video, with related examples and activities included as references.</p>
        <Link className="t-small text-blue hover:underline" href={href({}) + "&syllabus=1"}>Choose from the syllabus instead</Link>
      </div> : initial ? (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-fg2">{certificate} Class {grade} · {subjectLabel} · {chapter?.name}</p>
          <Link href={href({})}
            className="t-small text-blue hover:underline">Choose another chapter</Link>
        </div>
      ) : (
        <ol className="mt-4 flex flex-wrap gap-x-6 gap-y-1 t-small text-fg2" aria-label="How it works">
          <li><span className="font-medium text-fg">1.</span> Choose board, class and subject</li>
          <li><span className="font-medium text-fg">2.</span> Tick topics from one chapter. Each gets a video. Use <Zap size={13} className="inline -mt-0.5 text-blue" aria-label="Quick video" /> for a one-off explanation.</li>
          <li><span className="font-medium text-fg">3.</span> Add worksheet problems on the next page</li>
        </ol>
      )}
      {chapterId && !initial && <p className="mt-3 t-small text-fg2">That syllabus item couldn’t be selected. Choose an item below to start your lesson.</p>}
      {!initial && (material
        ? <details className="mt-5" open={!material.board || !material.grade || !material.subject}>
          <summary className="cursor-pointer text-blue t-small">{certificate} Class {grade} · {subjectLabel} · Change class or subject</summary>
          <div className="mt-3">{picker}</div>
        </details>
        : <div className="mt-5">{picker}</div>)}
      {syllabus ? (
        <>
          {!material && <p className="mt-6 t-small text-fg3">
            {certificate} Class {grade} · {syllabus.status === "wip" ? (syllabus.source.url ? "Draft topics" : "Practice only") : `${syllabus.session} syllabus`} ·{" "}
            {syllabus.source.url ? <a href={syllabus.source.url} target="_blank" rel="noreferrer" className="underline hover:text-fg2">{syllabus.status === "wip" ? syllabus.source.title : "official source"}</a> : syllabus.source.title}
          </p>}
          <NewLessonForm material={material} key={`${material?.id ?? ""}-${board}-${grade}-${subject}-${initial?.chapterId ?? ""}-${initial?.keys[0] ?? ""}`}
            board={board} grade={grade} subject={subject} units={selectedUnits} initial={initial} initialSource={source}
            context={{ board, boardLabel: certificate, grade, subject: subjectLabel, subjectId: subject }} />
        </>
      ) : <p className="mt-8 text-fg2">No syllabus for this selection yet.</p>}
      </>}
    </div>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  const cls = "h-9 px-3.5 rounded-full border t-small flex items-center transition-colors";
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined}
      className={`${cls} ${active ? "border-blue border-2 px-[13px] bg-blue/10 text-fg font-medium" : "border-subtle bg-surface text-fg2 hover:text-fg hover:border-fg3"}`}>
      {active && <Check size={14} strokeWidth={2.5} className="mr-1.5 -ml-0.5 text-blue" aria-hidden />}
      {children}
    </Link>
  );
}
