import Link from "next/link";
import { conceptsForChapter, chapterRef, getConcept, getSyllabus, subjectsFor, normalizeTopics, type BoardId } from "@notesover/curriculum";
import type { ChapterItem } from "@/app/topics/TopicList";
import { NewLessonForm } from "./NewLessonForm";
import { Breadcrumbs } from "@/components/ui";

export const metadata = { title: "Create lesson" };

const BOARDS: { id: BoardId; label: string; wip?: boolean }[] = [
  { id: "cbse", label: "CBSE" },
  { id: "cisce", label: "ICSE / ISC" },
  { id: "wbbse", label: "West Bengal", wip: true },
];
const GRADES = [9, 10, 11, 12];
import { SUBJECT_LABEL } from "@/lib/labels";
const ORDER = ["physics", "chemistry", "mathematics", "biology", "science"];
type Search = Promise<Record<string, string | string[] | undefined>>;

/** Lesson builder, step 1: the same syllabus view as /topics, with topics, subtopics and concept visuals to tick. */
export default async function NewLesson({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const one = (k: string) => (Array.isArray(q[k]) ? q[k]![0] : q[k]) as string | undefined;
  const board = (BOARDS.find((b) => b.id === one("board") && !b.wip)?.id ?? "cbse") as BoardId;
  const grade = GRADES.includes(Number(one("grade"))) ? Number(one("grade")) : 10;
  const subjects = subjectsFor(board, grade).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const subject = subjects.includes(one("subject") ?? "") ? one("subject")! : subjects[0];
  const syllabus = subject ? getSyllabus(board, grade, subject) : undefined;
  const href = (p: Partial<{ board: string; grade: number; subject: string }>) => {
    const n = { board, grade, subject, ...p };
    return `/lessons/new?board=${n.board}&grade=${n.grade}&subject=${n.subject}`;
  };
  const certificate = syllabus?.certificate ?? (board === "cbse" ? "CBSE" : board.toUpperCase());
  const units = (syllabus?.units ?? []).map((u) => ({
    name: u.name,
    marks: u.marks,
    chapters: u.chapters.map((ch): ChapterItem => ({
      id: ch.id, name: ch.name, discipline: ch.discipline, formative: ch.assessment === "formative",
      topics: normalizeTopics(ch.topics),
      concepts: conceptsForChapter(chapterRef(syllabus!, ch.id)).map((c) => ({
        id: c.id, name: c.name, renderer: c.renderer,
        builtOn: c.prerequisites.map((p) => getConcept(p)?.name).filter((n): n is string => !!n).slice(0, 3),
      })),
    })),
  }));
  const chapterId = one("chapter");
  const unit = units.find((item) => item.chapters.some((ch) => ch.id === chapterId));
  const chapter = unit?.chapters.find((ch) => ch.id === chapterId);
  const topic = chapter?.topics.find((item) => item.name === one("topic"));
  const subtopic = topic?.subtopics.find((name) => name === one("subtopic"));
  const concept = chapter?.concepts.find((item) => item.id === one("concept"));
  const selected = concept
    ? { key: `concept:${concept.id}`, title: concept.name }
    : topic && subtopic
      ? { key: `sub:${topic.name}\u0000${subtopic}`, title: subtopic, openTopic: topic.name }
      : topic && !one("subtopic") ? { key: `topic:${topic.name}`, title: topic.name } : undefined;
  const initial = chapter && selected ? { chapterId: chapter.id, ...selected } : undefined;
  const selectedUnits = initial && unit && chapter ? [{ ...unit, chapters: [chapter] }] : units;
  const subjectLabel = SUBJECT_LABEL[subject] ?? subject;

  return (
    <div className="w-full max-w-[920px] mx-auto pt-6 md:pt-10 pb-20">
      {initial && <Breadcrumbs className="mb-2" items={[{ label: "Syllabus", href: `/topics?${new URLSearchParams({ board, grade: String(grade), subject })}` }, { label: "Create lesson" }]} />}
      <h1 className="t-h1">Create lesson</h1>
      {initial ? (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-fg2">{certificate} Class {grade} · {subjectLabel} · {chapter?.name}</p>
          <Link href={`/topics?${new URLSearchParams({ board, grade: String(grade), subject })}`}
            className="t-small text-blue hover:underline">Browse syllabus</Link>
        </div>
      ) : (
        <ol className="mt-3 flex flex-wrap gap-x-6 gap-y-1 t-small text-fg2" aria-label="How it works">
          <li><span className="font-medium text-fg">1.</span> Choose board, class and subject</li>
          <li><span className="font-medium text-fg">2.</span> Tick what to cover, from one chapter</li>
          <li><span className="font-medium text-fg">3.</span> Add worksheet problems on the next page</li>
        </ol>
      )}
      {chapterId && !initial && <p className="mt-3 t-small text-fg2">That syllabus item couldn’t be selected. Choose an item below to start your lesson.</p>}
      {!initial && <div className="mt-7 flex flex-col gap-3">
        <Row label="Board">
          {BOARDS.map((b) => b.wip
            ? <Chip key={b.id} disabled title="Coming soon">{b.label}<span className="ml-1.5 t-caption text-fg3">soon</span></Chip>
            : <Chip key={b.id} href={href({ board: b.id })} active={b.id === board}>{b.label}</Chip>)}
        </Row>
        <Row label="Class">
          {GRADES.map((g) => <Chip key={g} href={href({ grade: g })} active={g === grade}>{g}</Chip>)}
          <Chip disabled title="Classes 1–8 are coming soon">1–8<span className="ml-1.5 t-caption text-fg3">soon</span></Chip>
        </Row>
        <Row label="Subject">{subjects.map((s) => <Chip key={s} href={href({ subject: s })} active={s === subject}>{SUBJECT_LABEL[s] ?? s}</Chip>)}</Row>
      </div>}
      {syllabus ? (
        <>
          <p className="mt-6 t-small text-fg3">
            {certificate} Class {grade} · {syllabus.session} syllabus ·{" "}
            <a href={syllabus.source.url} target="_blank" rel="noreferrer" className="underline hover:text-fg2">official source</a>
            {syllabus.review.state === "pending" && <> · topic list awaiting teacher review</>}
          </p>
          <NewLessonForm key={`${board}-${grade}-${subject}-${initial?.chapterId ?? ""}-${initial?.key ?? ""}`}
            board={board} grade={grade} subject={subject} units={selectedUnits} initial={initial}
            context={{ board, boardLabel: certificate, grade, subject: subjectLabel, subjectId: subject }} />
        </>
      ) : <p className="mt-8 text-fg2">No syllabus for this selection yet.</p>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3 flex-wrap">
      <span className="w-16 t-caption text-fg2 shrink-0" aria-hidden>{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ href, active, disabled, title, children }: { href?: string; active?: boolean; disabled?: boolean; title?: string; children: React.ReactNode }) {
  const cls = "h-9 px-3.5 rounded-full border t-small flex items-center transition-colors";
  if (disabled || !href) return <span title={title} aria-disabled className={`${cls} border-subtle text-fg3 cursor-not-allowed`}>{children}</span>;
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined}
      className={`${cls} ${active ? "border-blue bg-blue/10 text-fg font-medium" : "border-subtle bg-surface text-fg2 hover:text-fg hover:border-fg3"}`}>
      {children}
    </Link>
  );
}
