/** One vocabulary for the whole app: what teachers read for boards, subjects and video options. */
export const BOARD_LABEL: Record<string, string> = { competitive: "Competitive", cbse: "CBSE", cisce: "ICSE / ISC", wbbse: "West Bengal (WBBSE)", wbchse: "West Bengal (WBCHSE)" };
export const SUBJECT_LABEL: Record<string, string> = { mathematics: "Maths", science: "Science", physics: "Physics", chemistry: "Chemistry", biology: "Biology", "physical-science": "Physical Science", "life-science": "Life Science",
  "english": "English",
  "english-a": "English A",
  "bengali": "Bengali",
  "bengali-b": "Bengali B",
  "hindi": "Hindi",
  "hindi-b": "Hindi B",
  "sanskrit": "Sanskrit",
  "social-science": "Social Science",
  "history": "History",
  "geography": "Geography",
  "civics": "Civics",
  "economics": "Economics",
  "computer-applications": "Computer Applications",
  "computer-science": "Computer Science",
  "political-science": "Political Science",
  "accountancy": "Accountancy",
  "business-studies": "Business Studies",
  "psychology": "Psychology",
  "sociology": "Sociology",
  "physical-education": "Physical Education",
};
export const LENGTH_LABEL: Record<string, string> = { short: "Quick", medium: "Standard", deep: "Deep dive" };
export const LENGTH_HINT: Record<string, string> = { short: "~2 min", medium: "~4 min", deep: "~7 min" };
export const STYLE_LABEL: Record<string, string> = { intuitive: "Intuitive", rigorous: "Rigorous", eli5: "ELI5" };
/** "Intuitive · with examples" — ELI5 always has examples, so it never says so twice. */
export const styleWithExamples = (style: string, examples?: boolean) => STYLE_LABEL[style] ? `${STYLE_LABEL[style]}${examples && style !== "eli5" ? " · with examples" : ""}` : style;

export const boardLabel = (b: string) => BOARD_LABEL[b] ?? b;
export const subjectLabel = (s: string) => SUBJECT_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
/** A subject as its board names the paper in that class, e.g. CBSE 11 English is "English Core". */
export function courseLabel(board: string, grade: number, id: string) {
  const label = subjectLabel(id);
  if (board === "cbse" && grade === 8 && id === "computer-applications") return "Computational Thinking & AI";
  if (board === "wbchse" && ["english", "bengali", "hindi"].includes(id)) return label + (id === "english" ? " B" : " A");
  if (board === "cbse" && grade === 10 && id === "hindi") return "Hindi A";
  if (board === "cbse" && grade >= 11 && ["english", "hindi", "sanskrit"].includes(id)) return `${label} Core`;
  return label;
}

const SUBJECT_GROUPS: { label: string; ids: string[] }[] = [
  { label: "Science & maths", ids: ["physics", "chemistry", "mathematics", "biology", "science", "physical-science", "life-science"] },
  { label: "Languages", ids: ["english", "english-a", "bengali", "bengali-b", "hindi", "hindi-b", "sanskrit"] },
  { label: "Humanities", ids: ["social-science", "history", "geography", "civics", "political-science", "economics", "psychology", "sociology"] },
  { label: "Commerce", ids: ["accountancy", "business-studies"] },
];
const GROUPED = new Set(SUBJECT_GROUPS.flatMap((g) => g.ids));

/** Subjects in the order and groups every picker shows. Anything not listed lands in "More", so a new subject is never hidden. */
export const groupSubjects = (subjects: string[]) => [
  ...SUBJECT_GROUPS.map((g) => ({ label: g.label, subjects: g.ids.filter((id) => subjects.includes(id)) })),
  { label: "More", subjects: subjects.filter((id) => !GROUPED.has(id)) },
].filter((g) => g.subjects.length);

export const lengthLabel = (l: string) => LENGTH_LABEL[l] ?? l;
export const styleLabel = (s: string) => STYLE_LABEL[s] ?? s;

/** Only same-origin app paths ("/x", not "//evil.com" or "/\\evil.com"). */
export const safePath = (p: string | null | undefined) => (p && /^\/(?![/\\])/.test(p) ? p : null);

/** "CBSE · Class 10 · Physics": what a textbook or set of notes is for. Empty when it suits anything. */
export const corpusScope = (c: { board: string | null; grade: number | null; subject: string | null }) =>
  [c.board && boardLabel(c.board), c.grade && `Class ${c.grade}`, c.subject && subjectLabel(c.subject)].filter(Boolean).join(" · ");

export const lessonLevel = (board: string, grade: number) =>
  board === "competitive" ? boardLabel(board) : `${boardLabel(board)} Class ${grade}`;
