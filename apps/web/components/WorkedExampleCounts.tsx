"use client";

import { EXERCISE_TYPES, EXERCISE_TYPE_LABELS, MAX_EXERCISE_QUESTIONS, type ExerciseCounts } from "@/lib/exerciseSettings";

export function WorkedExampleCounts({ counts, onChange, disabled }: {
  counts: ExerciseCounts;
  onChange: (counts: ExerciseCounts) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="t-small font-medium">Questions per topic or subtopic</legend>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {EXERCISE_TYPES.map((type) => (
          <label key={type} className="flex flex-col justify-end gap-1 t-small">
            {EXERCISE_TYPE_LABELS[type]}
            <select className="min-h-9 rounded-[7px] border border-subtle bg-surface px-2" value={counts[type]}
              onChange={(event) => onChange({ ...counts, [type]: Number(event.target.value) })}>
              {Array.from({ length: MAX_EXERCISE_QUESTIONS + 1 }, (_, count) => <option key={count}>{count}</option>)}
            </select>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
