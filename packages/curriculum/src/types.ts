export type BoardId = "cbse" | "cisce" | "wbbse" | "wbchse";
export type StageId = "foundational" | "preparatory" | "middle" | "secondary" | "higher-secondary";
export type Subject = "english-a" | "bengali-b" | "hindi-b" | "english" | "bengali" | "hindi" | "sanskrit" | "social-science" | "history" | "geography" | "civics" | "economics" | "computer-applications" | "computer-science" | "political-science" | "accountancy" | "business-studies" | "psychology" | "sociology" | "physical-education" | "physical-science" | "life-science" | "mathematics" | "science" | "physics" | "chemistry" | "biology";
export type Discipline = "mathematics" | "physics" | "chemistry" | "biology" | "earth-science";
export type Renderer = "manim" | "manim+rdkit" | "3d" | "svg-motion";

export type Chapter = {
  id: string;
  name: string;
  /** Set on combined-science chapters (e.g. CBSE 9–10 Science) to say which discipline they belong to. */
  discipline?: Discipline;
  /** "formative" is outside the theory exam. "practical" belongs to the lab syllabus. */
  assessment?: "formative" | "practical";
  periods?: number;
  /** A topic can be a title or a structured list of subtopics. */
  topics: TopicEntry[];
};
export type Topic = { name: string; subtopics?: string[] };
export type TopicEntry = string | Topic;
export type Unit = { name: string; marks?: number; periods?: number; section?: string; chapters: Chapter[] };
export type Syllabus = {
  board: BoardId;
  certificate?: "ICSE" | "ISC";
  grade: number;
  stage: StageId;
  subject: Subject;
  session: string;
  boardExamYear?: number;
  status: "complete" | "wip";
  review: { state: "pending" | "reviewed"; method: string };
  source: { title: string; url?: string };
  notes?: string;
  markGroups?: { units: string[]; marks: number; note?: string }[];
  units: Unit[];
};

export type Concept = {
  id: string;
  name: string;
  subject: Discipline;
  firstGrade: number;
  visual: string;
  renderer: Renderer;
  prerequisites: string[];
  /** Chapter refs: "<board>/<grade 2-digit>/<subject>#<chapterId>". */
  appearsIn: string[];
  note?: string;
};

export type ChapterRef = `${BoardId}/${string}/${Subject}#${string}`;
