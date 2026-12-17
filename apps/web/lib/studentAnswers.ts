import type { StudentQuestion, StudentResponse } from "./studentPractice";
import type { ExerciseType } from "./exerciseSettings";

type Question = { text: string; answer: string | null; solution: string | null; exerciseType?: ExerciseType | null };
const letters = "ABCD";
const choicesAtEnd = /\n\s*\nA\) ([^\n]+)\nB\) ([^\n]+)\nC\) ([^\n]+)\nD\) ([^\n]+)$/;
const units = {
  "m/s": ["speed", 1], "km/h": ["speed", 1 / 3.6], "cm/s": ["speed", 0.01],
  m: ["length", 1], cm: ["length", 0.01], mm: ["length", 0.001], km: ["length", 1000],
  s: ["time", 1], min: ["time", 60], h: ["time", 3600],
  g: ["mass", 0.001], kg: ["mass", 1],
  "m/s^2": ["acceleration", 1], "cm/s^2": ["acceleration", 0.01],
  N: ["force", 1], J: ["energy", 1], W: ["power", 1], "%": ["percentage", 1],
} as const;

function quantity(text: string) {
  const match = text.trim().replace(/−/g, "-").match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(.*)$/);
  if (!match) return null;
  const unit = match[2].replace(/\s+/g, "").replace(/²/g, "^2");
  if (unit && !Object.hasOwn(units, unit)) return null;
  const [dimension, factor] = unit ? units[unit as keyof typeof units] : ["number", 1];
  const value = Number(match[1]) * factor;
  return Number.isFinite(value) ? { dimension, value } : null;
}

function answerKey(question: Question) {
  if (question.exerciseType === "explain") return { format: "written" as const, text: question.text };
  const text = question.text.trim().replace(/\r\n/g, "\n");
  const options = text.match(choicesAtEnd);
  const correct = question.answer?.trim();
  if (options) {
    const choices = options.slice(1).map((option) => option.trim());
    const keyed = correct?.match(/^([A-D])\) (.+)$/);
    if (keyed && choices.every(Boolean) && new Set(choices.map((choice) => choice.toLowerCase())).size === 4
      && choices[letters.indexOf(keyed[1])] === keyed[2].trim()) {
      return { format: "choice" as const, text: text.slice(0, options.index).trimEnd(), choices, correct: keyed[1] };
    }
    return { format: "written" as const, text: question.text };
  }
  const expected = correct ? quantity(correct) : null;
  return expected ? { format: "number" as const, text: question.text, expected } : { format: "written" as const, text: question.text };
}

export function describeStudentQuestion(question: Question, publishedAt: Date | string) {
  const key = answerKey(question);
  const practice: StudentQuestion = {
    revision: typeof publishedAt === "string" ? publishedAt : publishedAt.toISOString(),
    format: key.format,
    hasSolution: Boolean(question.solution?.trim() || question.answer?.trim()),
  };
  if (key.format === "choice") practice.choices = key.choices;
  return { text: key.text, practice };
}

export function checkStudentAnswer(question: Question, answer: string): StudentResponse["feedback"] {
  const key = answerKey(question);
  if (key.format === "written") return undefined;
  if (key.format === "choice") {
    if (!/^[A-D]$/.test(answer)) return "unrecognized";
    return key.correct === answer ? "correct" : "incorrect";
  }
  const actual = quantity(answer);
  if (!actual || actual.dimension !== key.expected.dimension) return "unrecognized";
  const tolerance = Math.abs(key.expected.value) * 1e-9;
  return Math.abs(actual.value - key.expected.value) <= tolerance ? "correct" : "incorrect";
}
