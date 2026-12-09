export const EXERCISE_TYPES = ["conceptCheck", "apply", "explain", "transfer"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];
export type ExerciseCounts = Record<ExerciseType, number>;

export const EXERCISE_TYPE_LABELS: Record<ExerciseType, string> = {
  conceptCheck: "Concept check (multiple choice)",
  apply: "Apply",
  explain: "Explain",
  transfer: "Transfer",
};

export const DEFAULT_EXERCISE_COUNTS: ExerciseCounts = { conceptCheck: 1, apply: 1, explain: 1, transfer: 1 };
export const DEFAULT_WORKED_EXAMPLE_COUNTS: ExerciseCounts = { conceptCheck: 1, apply: 1, explain: 0, transfer: 1 };
export const MAX_EXERCISE_QUESTIONS = 12;
export const LESSON_WORKED_EXAMPLE_LIMIT = 200;

export function exerciseSize(counts: ExerciseCounts) {
  return EXERCISE_TYPES.reduce((total, type) => total + counts[type], 0);
}

export function missingWorkedExampleCounts(examples: { exampleType?: ExerciseType | null }[], wanted: ExerciseCounts) {
  const missing = { ...wanted };
  for (const { exampleType } of examples) {
    if (exampleType && missing[exampleType] > 0) missing[exampleType]--;
  }
  return missing;
}
