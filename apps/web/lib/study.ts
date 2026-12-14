/** Study: the parts shared by the student's pages and the server. No syllabus data here, so it stays small in the browser. */
import type { ExerciseCounts } from "./exerciseSettings";
import { examGroups } from "./competitive";

export const SCHOOL_TRACK = "school";
export const MAX_STUDENT_EXAMS = 5;

export const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "");

/** Exams a Class 9–12 student sits. Teachers pick from the full list in lib/competitive.ts. */
const STUDENT_EXAM_TYPES: Record<string, string[] | null> = {
  "Engineering entrance": null,
  "Medical, dental & nursing": ["NEET UG", "AIIMS BSc Nursing"],
  "State entrance tests": ["WBJEE", "MHT CET", "KCET", "KEAM", "AP EAPCET", "TG EAPCET", "GUJCET", "OJEE", "Assam CEE", "BCECE", "JENPAS UG"],
  "University entrance": ["CUET UG", "IISER Aptitude Test (IAT)", "NEST", "SET (Symbiosis)", "Christ University Entrance Test", "AMU Entrance Exam", "JMI Entrance Exam", "PUBDET", "SAT", "ACT"],
  "Law": ["CLAT UG", "AILET", "SLAT", "MH CET Law", "AP LAWCET", "TG LAWCET", "KLEE"],
  "Design, architecture & hospitality": ["NATA", "UCEED", "NID DAT", "NIFT Entrance Exam", "FDDI AIST", "NCHM JEE", "JEE Advanced AAT"],
  "Defence & police recruitment": ["UPSC NDA & NA"],
  "Olympiads": null,
};
const TYPE_LABEL: Record<string, string> = { "Defence & police recruitment": "Defence" };

export type StudentExam = { name: string; type: string; group: string; slug: string };
export const studentExams: StudentExam[] = Object.entries(STUDENT_EXAM_TYPES).flatMap(([type, only]) =>
  (examGroups.find((g) => g.type === type)?.exams ?? []).filter((name) => !only || only.includes(name))
    .map((name) => ({ name, type, group: TYPE_LABEL[type] ?? type, slug: slug(name) })));
export const popularStudentExams = ["JEE Main", "JEE Advanced", "NEET UG", "CUET UG", "WBJEE", "MHT CET", "CLAT UG", "IOQM"];

/** A submitted exam list as known names without repeats, or null when something in it isn't offered. */
export function cleanExams(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const names = [...new Set(v)];
  return names.length <= MAX_STUDENT_EXAMS && names.every((n) => studentExams.some((e) => e.name === n)) ? names : null;
}

/* ---------- watching ---------- */

const PARTS = 20;
/** 80% of a video, counted by what was played. Skipping ahead doesn't count. */
const DONE_PARTS = 16;

export function markPlayed(bits: number, time: number, duration: number) {
  if (!(duration > 0) || time < 0) return bits;
  return bits | (1 << Math.min(PARTS - 1, Math.floor((time / duration) * PARTS)));
}
export function playedParts(bits: number) {
  let n = 0;
  for (let b = bits; b; b &= b - 1) n++;
  return n;
}
export const playedPercent = (bits: number) => Math.round((playedParts(bits) / PARTS) * 100);
export const playedEnough = (bits: number) => playedParts(bits) >= DONE_PARTS;

/** A topic is done once its overview is watched, or all of its subtopics are. */
export function topicDone(topic: { unit: { watched: boolean } | null; subs: { watched: boolean }[] }) {
  return Boolean(topic.unit?.watched) || (topic.subs.length > 0 && topic.subs.every((s) => s.watched));
}

/* ---------- practice ---------- */

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
export const PRACTICE_SIZES = [3, 5, 10] as const;

/** How an exam asks: mostly numbers, written work, or multiple choice (everything else). */
const MIXED_EXAMS = new Set(["JEE Main", "JEE Advanced"]);
const NUMBER_EXAMS = new Set(["IOQM"]);
const WRITTEN_EXAMS = new Set(["RMO", "INMO", "INPhO", "INChO", "INBO", "INAO", "INJSO"]);

/** Which kinds of question make up a practice set. Exams follow their paper; school mixes choice, short and written answers. */
export function practiceCounts(exam: string | null, size: number): ExerciseCounts {
  const counts: ExerciseCounts = { conceptCheck: 0, apply: 0, explain: 0, transfer: 0 };
  if (exam && NUMBER_EXAMS.has(exam)) counts.apply = size;
  else if (exam && WRITTEN_EXAMS.has(exam)) { counts.explain = Math.floor(size / 3); counts.transfer = size - counts.explain; }
  else if (exam && MIXED_EXAMS.has(exam)) { counts.apply = Math.floor(size / 3); counts.conceptCheck = size - counts.apply; }
  else if (exam) counts.conceptCheck = size;
  else { counts.explain = Math.floor(size / 4); counts.conceptCheck = Math.ceil(size / 2); counts.apply = size - counts.conceptCheck - counts.explain; }
  return counts;
}

const LEVEL: Record<Difficulty, string> = {
  easy: "Keep every question easy: one idea and one or two steps, for a student meeting the topic for the first time.",
  medium: "Keep every question at a medium level: typical of the exam, needing two or three connected steps.",
  hard: "Make every question hard but fair: several connected steps or a less familiar situation, at the top end of what the exam asks.",
};
export function practiceGuidance(exam: string | null, difficulty: Difficulty) {
  return `${LEVEL[difficulty]} ${exam
    ? `The student is preparing for ${exam}. Write each question in the style of that exam's paper, so a conceptCheck is a full exam-style multiple-choice question and an apply question has a single numerical final answer when the topic allows it.`
    : "The student is preparing for school and board exams. Give an apply question a single numerical final answer with its unit when the topic allows it."}`;
}

/* ---------- narrators ---------- */

/** A short list on purpose: each extra voice means fewer students can share the same finished video. */
export const STUDY_VOICES = [
  { id: "hinglish-f", label: "Hinglish · Ananya" },
  { id: "hindi-f", label: "Hindi · Meera" },
  { id: "enin-f", label: "English · Priya" },
];
export const isStudyVoice = (v: unknown): v is string => STUDY_VOICES.some((x) => x.id === v);

/* ---------- what the pages show ---------- */

export type StudyStatus = "idle" | "cached" | "running" | "paused" | "failed" | "done";
export type UnitView = { key: string; name: string; watched: boolean; percent: number; status: StudyStatus; practice: { correct: number; total: number } | null };
export type TopicView = { key: string; name: string; unit: UnitView | null; subs: UnitView[]; done: boolean };
export const studyPath = (...parts: string[]) => ["/s/study", ...parts.map(encodeURIComponent)].join("/");

/** The track a stored study chapter belongs to. */
export const trackOf = (board: string, chapterRef: string) => (board === "competitive" ? slug(chapterRef.replace(/^competitive:/, "")) : SCHOOL_TRACK);
