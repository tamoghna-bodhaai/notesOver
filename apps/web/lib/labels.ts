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
export const STYLE_LABEL: Record<string, string> = { intuitive: "Intuitive", rigorous: "Rigorous" };

export const boardLabel = (b: string) => BOARD_LABEL[b] ?? b;
export const subjectLabel = (s: string) => SUBJECT_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
export const lengthLabel = (l: string) => LENGTH_LABEL[l] ?? l;
export const styleLabel = (s: string) => STYLE_LABEL[s] ?? s;

/** Only same-origin app paths ("/x", not "//evil.com" or "/\\evil.com"). */
export const safePath = (p: string | null | undefined) => (p && /^\/(?![/\\])/.test(p) ? p : null);

/** "CBSE · Class 10 · Physics": what a textbook or set of notes is for. Empty when it suits anything. */
export const corpusScope = (c: { board: string | null; grade: number | null; subject: string | null }) =>
  [c.board && boardLabel(c.board), c.grade && `Class ${c.grade}`, c.subject && subjectLabel(c.subject)].filter(Boolean).join(" · ");

export const lessonLevel = (board: string, grade: number) =>
  board === "competitive" ? boardLabel(board) : `${boardLabel(board)} Class ${grade}`;
