/** Textbooks & notes: shapes and limits shared by the browser, the API and the worker. */
import { z } from "zod";

export const CORPUS_FILE_BYTES = 30 * 1024 * 1024;
export const CORPUS_FILE_PAGES = 60;
export const CORPUS_FILES = 20;
export const CORPUS_PAGES = 400;
export const CORPUS_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md";

export type SectionKind = "concept" | "example" | "exercise" | "activity" | "summary";
export const SECTION_KINDS: SectionKind[] = ["concept", "example", "exercise", "activity", "summary"];

/** How a material teaches. Detected from its pages, then the teacher's to edit. */
export const STYLE_FIELDS = [
  { id: "tone", label: "Tone", hint: "How it speaks to the student" },
  { id: "order", label: "Order of explanation", hint: "What comes first, next and last, such as activity, observation, definition, example" },
  { id: "definitions", label: "Definitions", hint: "How new terms and laws are introduced and worded" },
  { id: "notation", label: "Notation and key terms", hint: "Symbols, units, sign conventions and the exact terms it uses" },
  { id: "examples", label: "Worked examples", hint: "How solutions are set out, and the kind of situations they use" },
  { id: "questions", label: "Questions", hint: "Types of question it asks and how hard they are" },
  { id: "avoid", label: "Avoid", hint: "Methods or topics beyond this material" },
  { id: "notes", label: "Your instructions", hint: "Anything else every lesson from this material should follow" },
] as const;
export type StyleField = (typeof STYLE_FIELDS)[number]["id"];
const field = z.string().trim().max(1500, "Keep each part of the style under 1,500 characters.")
  // Older detections wrapped inline formulas in pairs of ANSI escape characters.
  .transform((text) => text.replace(/\x1b([^\x1b]+)\x1b/g, (_, latex: string) => `$${latex}$`).replace(/\x1b/g, ""))
  .default("");
export const corpusStyleSchema = z.object({ tone: field, order: field, definitions: field, notation: field, examples: field, questions: field, avoid: field, notes: field });
export type CorpusStyle = z.infer<typeof corpusStyleSchema>;
export const EMPTY_STYLE: CorpusStyle = { tone: "", order: "", definitions: "", notation: "", examples: "", questions: "", avoid: "", notes: "" };

/** A newly detected style replaces only the parts the teacher hasn't changed. */
export function mergeStyle(current: CorpusStyle, before: CorpusStyle | null, detected: CorpusStyle): CorpusStyle {
  const out = { ...current };
  for (const { id } of STYLE_FIELDS) if (current[id] === (before?.[id] ?? "")) out[id] = detected[id];
  return out;
}

/** close: content, sequence and example types come from the material. guide: its style and notation, with freer content. */
export type SourceMode = "close" | "guide";
export const SOURCE_MODES: { id: SourceMode; label: string; hint: string }[] = [
  { id: "close", label: "Follow closely", hint: "Content, order and examples come from the material" },
  { id: "guide", label: "Use as a guide", hint: "Its style and notation, with freer content" },
];
export type LessonSource = { corpusId: string; name: string; mode: SourceMode };
export type BookItemKind = "definition" | "law" | "formula" | "example" | "question" | "answer";
/** One definition, example or question, cut from a section's transcript. "answer" is an entry of a printed answer list. */
export type BookItem = { kind: BookItemKind; label: string; text: string; options?: string[]; answer?: string; solution?: string; /** Can't be used on its own: it needs a figure, a table or another question. */ partial?: boolean };
/** Where a lesson question was taken from, word for word. Kept with the question, so it outlives the material. */
export type SourceRef = { corpusId: string; name: string; label: string; heading: string; pageStart: number; pageEnd: number };
export type SourceMatch = { pinned?: boolean; corpusId: string; revision: number; sectionIds: string[]; covered: boolean; /** MATCH_VERSION it was found with. */ v?: number };

export type CorpusFile = { id: string; name: string; kind: string; status: "figures" | "queued" | "reading" | "ready" | "failed"; pages: number | null; pagesRead: number; error: string | null; stuck: boolean };
export type CorpusSection = { figureCount?: number | null; id: string; fileId: string; heading: string; kind: SectionKind; pageStart: number; pageEnd: number; summary: string };
export type CorpusSummary = {
  id: string; name: string; board: string | null; grade: number | null; subject: string | null;
  mine: boolean; owner: string | null; shared: boolean;
  /** empty: nothing read yet. reading: files or style in progress. ready: a lesson can use it. */
  status: "empty" | "reading" | "ready";
  files: number; failed: number; pages: number; updatedAt: number;
};
export type CorpusDetail = Omit<CorpusSummary, "files"> & {
  files: CorpusFile[]; sections: CorpusSection[]; style: CorpusStyle; styleDetected: CorpusStyle | null;
  styleStatus: "none" | "pending" | "ready" | "failed"; lessons: number;
  /** The teacher's school, if they belong to one they can share with. */
  school: string | null;
};
/** Word and text files have no page numbers: their sections carry 0. */
export const pageLabel = (s: { pageStart: number; pageEnd: number }) => (!s.pageStart ? "" : s.pageStart === s.pageEnd ? `p. ${s.pageStart}` : `pp. ${s.pageStart}–${s.pageEnd}`);

export function materialHref(c: Pick<CorpusSummary, "board" | "grade" | "subject" | "id">) {
  const q = new URLSearchParams({ source: c.id });
  if (c.board) q.set("board", c.board);
  if (c.grade) q.set("grade", String(c.grade));
  if (c.subject) q.set("subject", c.subject);
  return `/lessons/new?${q}`;
}

// Keep worked examples and questions with the explanation that precedes them.
export function materialTopics(sections: CorpusSection[]) {
  const topics: { section: CorpusSection; ids: string[] }[] = [];
  for (const section of sections) {
    const last = topics.at(-1);
    if (last && last.section.fileId === section.fileId && ["example", "exercise", "activity"].includes(section.kind)) {
      last.ids.push(section.id);
    } else topics.push({ section, ids: [section.id] });
  }
  return topics;
}
export type BookFigure = { page: number; caption: string; box: number[]; jpeg: string };
