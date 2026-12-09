import { z } from "zod";
import { exerciseFigureSchema } from "./exerciseFigure";
import { EXERCISE_TYPES, MAX_EXERCISE_QUESTIONS, exerciseSize, type ExerciseCounts } from "./exerciseSettings";

const exerciseType = z.enum(EXERCISE_TYPES);
export const exerciseCountsSchema = z.record(exerciseType, z.number().int().min(0).max(MAX_EXERCISE_QUESTIONS))
  .refine((counts) => {
    const total = exerciseSize(counts);
    return total > 0 && total <= MAX_EXERCISE_QUESTIONS;
  });

const questionText = z.string().trim().min(1).max(4000);
const singleLine = questionText.refine((text) => !/[\r\n]/.test(text));
const choices = singleLine.array().length(4).refine(distinct);
const draft = z.object({
  questions: z.array(z.object({
    type: exerciseType,
    question: questionText,
    options: choices.optional(),
    answer: questionText,
    steps: singleLine.array().min(1).max(12),
    figure: exerciseFigureSchema.nullish(),
  })).max(MAX_EXERCISE_QUESTIONS),
});

function distinct(values: string[]) {
  return new Set(values.map((value) => value.toLowerCase().replace(/\s+/g, " "))).size === values.length;
}

export function parseExerciseDraft(value: unknown, counts: ExerciseCounts) {
  const parsed = draft.safeParse(value);
  if (!parsed.success) return null;

  const { questions } = parsed.data;
  if (!distinct(questions.map(({ question }) => question))) return null;

  const grouped = EXERCISE_TYPES.map((type) => questions.filter((question) => question.type === type));
  if (grouped.some((group, index) => group.length !== counts[EXERCISE_TYPES[index]])) return null;
  if (questions.some(({ type, options, answer }) => type === "conceptCheck"
    ? !options || !/^[A-D]$/.test(answer)
    : options !== undefined)) return null;

  return grouped.flat().map(({ type, question, options, answer, steps, figure }) => ({
    exerciseType: type,
    text: options ? question + "\n\n" + options.map((choice, i) => `${"ABCD"[i]}) ${choice}`).join("\n") : question,
    answer: options ? `${answer}) ${options["ABCD".indexOf(answer)]}` : answer,
    solution: steps.join("\n"),
    exerciseFigure: figure ?? null,
  }));
}
