import { EXERCISE_SIZE } from "./lessonOrder";
import { exerciseFigureSchema, type ExerciseFigure } from "./exerciseFigure";

const questionText = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 4000 ? value.trim() : null;

function distinct(values: string[]) {
  return new Set(values.map((value) => value.toLowerCase().replace(/\s+/g, " "))).size === values.length;
}

export function parseExerciseDraft(value: unknown): { text: string; figure: ExerciseFigure | null }[] | null {
  if (!value || typeof value !== "object") return null;
  const { conceptCheck, apply, explain, transfer, figures } = value as {
    conceptCheck?: { question?: unknown; options?: unknown };
    apply?: unknown;
    explain?: unknown;
    transfer?: unknown;
    figures?: unknown;
  };
  const options = Array.isArray(conceptCheck?.options) ? conceptCheck.options.map(questionText) : [];
  if (options.length !== 4 || options.some((option) => !option || option.includes("\n"))) return null;
  const choices = options as string[];
  if (!distinct(choices)) return null;
  const questions = [conceptCheck?.question, apply, explain, transfer].map(questionText);
  if (questions.some((question) => !question)) return null;
  const texts = questions as string[];
  if (texts.length !== EXERCISE_SIZE || !distinct(texts)) return null;
  texts[0] += "\n\n" + choices.map((choice, i) => `${"ABCD"[i]}) ${choice}`).join("\n");
  const parsedFigures = parseFigures(figures);
  if (parsedFigures === null) return null;
  return texts.map((text, index) => ({ text, figure: parsedFigures[index] ?? null }));
}

function parseFigures(value: unknown) {
  const figures: (ExerciseFigure | null)[] = [];
  if (value == null) return figures;
  if (!Array.isArray(value) || value.length !== EXERCISE_SIZE) return null;
  for (const figure of value) {
    if (figure === null) {
      figures.push(null);
      continue;
    }
    const parsed = exerciseFigureSchema.safeParse(figure);
    if (!parsed.success) return null;
    figures.push(parsed.data);
  }
  return figures;
}
