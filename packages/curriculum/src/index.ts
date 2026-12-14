import { commonSyllabi } from "./common";
import { syllabi as existing, concepts, boards, visualTypes } from "./data";
import type { BoardId, Chapter, Concept, Syllabus, TopicEntry } from "./types";

const syllabi = [...existing, ...commonSyllabi(existing)];

export * from "./types";
export { syllabi, concepts, boards, visualTypes };

const conceptById = new Map(concepts.map((c) => [c.id, c]));
const pad = (g: number) => String(g).padStart(2, "0");

export const chapterRef = (s: Pick<Syllabus, "board" | "grade" | "subject">, chapterId: string) => `${s.board}/${pad(s.grade)}/${s.subject}#${chapterId}`;

export function getSyllabus(board: BoardId, grade: number, subject: string): Syllabus | undefined {
  return syllabi.find((s) => s.board === board && s.grade === grade && s.subject === subject);
}

/** Subjects available for a board and grade, e.g. CBSE 10 -> ["mathematics", "science"]. */
export function subjectsFor(board: BoardId, grade: number): string[] {
  return syllabi.filter((s) => s.board === board && s.grade === grade).map((s) => s.subject);
}

export function getConcept(id: string): Concept | undefined {
  return conceptById.get(id);
}

/** Concepts that cover a chapter: the menu of ready visuals for that chapter. */
export function conceptsForChapter(ref: string): Concept[] {
  return concepts.filter((c) => c.appearsIn.includes(ref));
}

/** All chapters (any board) that teach a concept, for "also used in" and cross-board reuse. */
export function chaptersForConcept(id: string): { syllabus: Syllabus; chapter: Chapter }[] {
  const c = conceptById.get(id);
  if (!c) return [];
  return c.appearsIn.flatMap((ref) => {
    const [path, chapterId] = ref.split("#");
    const [board, grade, subject] = path.split("/");
    const s = getSyllabus(board as BoardId, Number(grade), subject);
    const ch = s?.units.flatMap((u) => u.chapters).find((x) => x.id === chapterId);
    return s && ch ? [{ syllabus: s, chapter: ch }] : [];
  });
}

/** Transitive prerequisites, nearest first (breadth-first). */
export function prerequisitesOf(id: string, depth = Infinity): Concept[] {
  const seen = new Set<string>([id]), out: Concept[] = [];
  let frontier = [id];
  for (let d = 0; d < depth && frontier.length; d++) {
    const next: string[] = [];
    for (const f of frontier) for (const p of conceptById.get(f)?.prerequisites ?? []) {
      if (seen.has(p)) continue;
      seen.add(p);
      const c = conceptById.get(p);
      if (c) { out.push(c); next.push(p); }
    }
    frontier = next;
  }
  return out;
}

/** Concepts that build directly on this one. */
export function dependentsOf(id: string): Concept[] {
  return concepts.filter((c) => c.prerequisites.includes(id));
}

/** Topics as { name, subtopics } whatever form the syllabus file uses. */
export const normalizeTopics = (topics: TopicEntry[]) =>
  topics.map((t) => (typeof t === "string" ? { name: t, subtopics: [] as string[] } : { name: t.name, subtopics: t.subtopics ?? [] }));
