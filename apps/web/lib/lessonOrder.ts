import type { ExerciseFigure } from "./exerciseFigure";
import type { StudentQuestion } from "./studentPractice";

export const LESSON_ITEM_LIMIT = 80;
export const LESSON_BATCH_LIMIT = 30;
export const PROBLEM_SOLVE_BATCH_LIMIT = 4;

export const topicKey = (name: string) => `topic:${name}`;
export const subtopicKey = (topic: string, name: string) => `sub:${topic}\u0000${name}`;
export const topicKeys = (topic: { name: string; subtopics: string[] }) =>
  [topicKey(topic.name), ...topic.subtopics.map((name) => subtopicKey(topic.name, name))];

type AttachedItem = { id: string; exampleFor?: string | null; exerciseFor?: string | null; exercisePosition?: number | null };

/** Keep attachments after their explainer, irrespective of the explainer's position in the lesson. */
export function lessonOutline<T extends AttachedItem>(items: T[]) {
  const examples = new Map<string, T[]>();
  const exercises = new Map<string, T[]>();
  const topLevel: T[] = [];
  for (const item of items) {
    if (item.exerciseFor) {
      const questions = exercises.get(item.exerciseFor) ?? [];
      questions.push(item);
      exercises.set(item.exerciseFor, questions);
    } else if (item.exampleFor) {
      const worked = examples.get(item.exampleFor) ?? [];
      worked.push(item);
      examples.set(item.exampleFor, worked);
    } else {
      topLevel.push(item);
    }
  }
  return topLevel.map((item) => ({
    item,
    examples: examples.get(item.id) ?? [],
    questions: (exercises.get(item.id) ?? []).sort((a, b) => (a.exercisePosition ?? 0) - (b.exercisePosition ?? 0)),
  }));
}

/** The request for an exam topic. `path` is "Subject — Topic — Subtopic". Teachers and students share videos through this exact wording. */
export const examTopicPrompt = (path: string, exam: string, type: string) =>
  `Explain "${path}" for a student preparing for ${exam} (${type}). Match the exam's level and question style.`;
export const topicName = (text: string) => text.match(/^Explain "(.*?)" for a /)?.[1] ?? text;
export const topicParentName = (text: string) => text.match(/, topic: (.+)\)\.$/)?.[1];

export type LessonOutlineItem = AttachedItem & {
  kind: string;
  text: string;
  title?: string;
  status: string;
  exercisePublished?: boolean;
  exerciseFigure?: ExerciseFigure | null;
  practice?: StudentQuestion;
};

export type ExerciseQuestion = { id: string; text: string; ready: boolean; figure?: ExerciseFigure | null; practice?: StudentQuestion };

export type LessonStep =
  | { id: string; kind: "video"; item: LessonOutlineItem }
  | { id: string; kind: "exercise"; title: string; questions: ExerciseQuestion[] };

/** Published worksheets can stand on their own while any of the surrounding videos are pending. */
export function lessonSteps(items: LessonOutlineItem[]): LessonStep[] {
  const steps: LessonStep[] = [];
  for (const { item, examples, questions } of lessonOutline(items)) {
    if (item.status === "done") {
      steps.push({ id: item.id, kind: "video", item });
      for (const example of examples) {
        if (example.status === "done") steps.push({ id: example.id, kind: "video", item: example });
      }
    }
    if (item.exercisePublished && questions.length) {
      steps.push({
        id: `exercise-${item.id}`,
        kind: "exercise",
        title: `${topicName(item.text)} exercise`,
        questions: questions.map((question) => ({
          id: question.id, text: question.text, ready: question.status === "done", figure: question.exerciseFigure,
          practice: question.practice,
        })),
      });
    }
  }
  return steps;
}
