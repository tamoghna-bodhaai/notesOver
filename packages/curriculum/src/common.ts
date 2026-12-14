import type { Syllabus, Subject, Chapter } from "./types";

// Shared lesson ideas, independent of board-specific reading lists.
type Strand = [string, string, string];
type Course = Partial<Record<Subject, Strand[]>>;
const practice: Course = {
  sanskrit: [
    ["Nouns and cases", "राम and लता declensions", "Using विभक्ति in sentences"],
    ["Verbs and tense", "Present tense with पठ्", "Forming the future tense"],
    ["Sentence construction", "Subject and verb agreement in Sanskrit", "Translating simple Sanskrit passages"],
  ],
  civics: [
    ["The Indian Constitution", "The Preamble and its ideals", "Fundamental rights and duties"],
    ["Representative government", "How elections work", "How Parliament makes laws"],
    ["Local government", "Panchayats and village assemblies", "Municipalities and public services"],
  ],
  "computer-applications": [
    ["Computer systems", "Memory and storage", "What operating systems do"],
    ["Spreadsheets", "Relative and absolute cell references", "Choosing charts for data"],
    ["Programming basics", "Writing algorithms with flowcharts", "Decisions and loops"],
  ],
  economics: [
    ["Production", "Factors of production", "Farm and non-farm activities"],
    ["Development", "Human capital", "Poverty and inequality"],
  ],
  "physical-education": [
    ["Fitness", "Endurance and flexibility", "Principles of warm-up and cool-down"],
    ["Team sports", "Football positions and teamwork", "Volleyball rotation and scoring"],
  ],
};

export function commonSyllabi(existing: Syllabus[]): Syllabus[] {
  return existing.filter(s => s.subject === "mathematics" && s.grade >= 8 && s.grade <= 10 &&
    (s.board === "wbbse" || (s.board === "cisce" && s.grade === 8))).flatMap(base => {
    const { board, grade, certificate, stage, session } = base;
    const courses: Course = board === "cisce"
      ? { sanskrit: practice.sanskrit }
      : { ...practice };
    if (grade === 8) delete courses.economics;
    return (Object.keys(courses) as Subject[]).filter(subject =>
      !existing.some(s => s.board === board && s.grade === grade && s.subject === subject)
    ).map((subject): Syllabus => ({
      board, grade, certificate, stage, session, subject,
      status: "wip",
      review: { state: "pending", method: "Check against the school's textbook and class plan." },
      source: { title: "No confirmed syllabus for this selection" },
      units: [{
        name: "Class " + grade + " practice",
        chapters: courses[subject]!.map(([name, first, second]): Chapter => ({
          id: name.split(" · ")[0].toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          name, topics: [first, second],
        })),
      }],
    }));
  });
}
