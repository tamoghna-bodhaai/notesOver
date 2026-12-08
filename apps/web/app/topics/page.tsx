import Link from "next/link";
import { conceptsForChapter, chapterRef, getConcept, getSyllabus, subjectsFor, type BoardId, normalizeTopics } from "@notesover/curriculum";
import { TopicList, type ChapterItem } from "./TopicList";

export const metadata = { title: "Syllabus topics" };

const BOARDS: { id: BoardId; label: string; wip?: boolean }[] = [
  { id: "cbse", label: "CBSE" },
  { id: "cisce", label: "ICSE / ISC" },
  { id: "wbbse", label: "West Bengal", wip: true },
];
const GRADES = [9, 10, 11, 12];
import { SUBJECT_LABEL } from "@/lib/labels";

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function TopicsPage({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const one = (k: string) => (Array.isArray(q[k]) ? q[k]![0] : q[k]) as string | undefined;
  const board = (BOARDS.find((b) => b.id === one("board") && !b.wip)?.id ?? "cbse") as BoardId;
  const grade = GRADES.includes(Number(one("grade"))) ? Number(one("grade")) : 10;
  const ORDER = ["physics", "chemistry", "mathematics", "biology", "science"];
  const subjects = subjectsFor(board, grade).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const subject = subjects.includes(one("subject") ?? "") ? one("subject")! : subjects[0];
  const syllabus = getSyllabus(board, grade, subject);
  const href = (p: Partial<{ board: string; grade: number; subject: string }>) => {
    const next = { board, grade, subject, ...p };
    // Changing board or class can drop the subject; the page falls back to the first one available.
    return `/topics?board=${next.board}&grade=${next.grade}&subject=${next.subject}`;
  };
  const certificate = syllabus?.certificate ?? (board === "cbse" ? "CBSE" : board.toUpperCase());

  const units = (syllabus?.units ?? []).map((u) => ({
    name: u.name,
    marks: u.marks,
    chapters: u.chapters.map((ch): ChapterItem => ({
      id: ch.id,
      name: ch.name,
      discipline: ch.discipline,
      formative: ch.assessment === "formative",
      topics: normalizeTopics(ch.topics),
      concepts: conceptsForChapter(chapterRef(syllabus!, ch.id)).map((c) => ({
        id: c.id,
        name: c.name,
        renderer: c.renderer,
        builtOn: c.prerequisites.map((p) => getConcept(p)?.name).filter((n): n is string => !!n).slice(0, 3),
      })),
    })),
  }));

  return (
    <div className="w-full max-w-[920px] mx-auto pt-6 md:pt-10 pb-20">
      <h1 className="t-h1">Syllabus topics</h1>
      <p className="mt-2 text-fg2 max-w-2xl">Find what you’re teaching and start a lesson from any topic, subtopic or ready-made visual. “Quick video” makes a one-off explanation outside a lesson.</p>

      <div className="mt-7 flex flex-col gap-3">
        <Row label="Board">
          {BOARDS.map((b) => b.wip
            ? <Chip key={b.id} disabled title="Coming soon">{b.label}<span className="ml-1.5 t-caption text-fg3">soon</span></Chip>
            : <Chip key={b.id} href={href({ board: b.id })} active={b.id === board}>{b.label}</Chip>)}
        </Row>
        <Row label="Class">
          {GRADES.map((g) => <Chip key={g} href={href({ grade: g })} active={g === grade}>{g}</Chip>)}
          <Chip disabled title="Classes 1–8 are coming soon">1–8<span className="ml-1.5 t-caption text-fg3">soon</span></Chip>
        </Row>
        <Row label="Subject">
          {subjects.map((s) => <Chip key={s} href={href({ subject: s })} active={s === subject}>{SUBJECT_LABEL[s] ?? s}</Chip>)}
        </Row>
      </div>

      {syllabus ? (
        <>
          <p className="mt-6 t-small text-fg3">
            {certificate} Class {grade} · {syllabus.session} syllabus ·{" "}
            <a href={syllabus.source.url} target="_blank" rel="noreferrer" className="underline hover:text-fg2">official source</a>
            {syllabus.review.state === "pending" && <> · topic list awaiting teacher review</>}
          </p>
          <TopicList
            key={`${board}-${grade}-${subject}`}
            units={units}
            context={{ board, boardLabel: certificate, grade, subject: SUBJECT_LABEL[subject] ?? subject, subjectId: subject }}
          />
        </>
      ) : (
        <p className="mt-8 text-fg2">No syllabus for this selection yet.</p>
      )}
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
