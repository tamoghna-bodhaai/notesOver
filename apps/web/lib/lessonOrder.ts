import type { ExerciseFigure } from "./exerciseFigure";

export const EXERCISE_STYLES = ["Concept check", "Apply", "Explain", "Transfer"] as const;
export const EXERCISE_SIZE = EXERCISE_STYLES.length;
export const LESSON_ITEM_LIMIT = 80;
export const LESSON_BATCH_LIMIT = 30;

type AttachedItem = { id: string; exampleFor?: string | null; exerciseFor?: string | null; exercisePosition?: number | null };

/** Keep attachments after their explainer, irrespective of the explainer's position in the lesson. */
export function lessonOutline<T extends AttachedItem>(items: T[]) {
  const examples = new Map<string, T>();
  const exercises = new Map<string, T[]>();
  const topLevel: T[] = [];
  for (const item of items) {
    if (item.exerciseFor) {
      const questions = exercises.get(item.exerciseFor) ?? [];
      questions.push(item);
      exercises.set(item.exerciseFor, questions);
    } else if (item.exampleFor) {
      examples.set(item.exampleFor, item);
    } else {
      topLevel.push(item);
    }
  }
  return topLevel.map((item) => ({
    item,
    example: examples.get(item.id),
    questions: (exercises.get(item.id) ?? []).sort((a, b) => (a.exercisePosition ?? 0) - (b.exercisePosition ?? 0)),
  }));
}

export const topicName = (text: string) => text.match(/^Explain "(.*?)" for a /)?.[1] ?? text;

export type LessonOutlineItem = AttachedItem & {
  kind: string;
  text: string;
  title?: string;
  status: string;
  exercisePublished?: boolean;
  exerciseFigure?: ExerciseFigure | null;
};

export type ExerciseQuestion = { id: string; text: string; ready: boolean; figure?: ExerciseFigure | null };

export type LessonStep =
  | { id: string; kind: "video"; item: LessonOutlineItem }
  | { id: string; kind: "exercise"; title: string; questions: ExerciseQuestion[] };

/** Published worksheets can stand on their own while any of the surrounding videos are pending. */
export function lessonSteps(items: LessonOutlineItem[]): LessonStep[] {
  const steps: LessonStep[] = [];
  for (const { item, example, questions } of lessonOutline(items)) {
    if (item.status === "done") {
      steps.push({ id: item.id, kind: "video", item });
      if (example?.status === "done") steps.push({ id: example.id, kind: "video", item: example });
    }
    if (item.exercisePublished && questions.length) {
      steps.push({
        id: `exercise-${item.id}`,
        kind: "exercise",
        title: `${topicName(item.text)} exercise`,
        questions: questions.map((question) => ({
          id: question.id, text: question.text, ready: question.status === "done", figure: question.exerciseFigure,
        })),
      });
    }
  }
  return steps;
}
