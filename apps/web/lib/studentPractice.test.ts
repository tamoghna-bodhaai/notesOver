import assert from "node:assert/strict";
import { test } from "node:test";
import type { LessonStep } from "./lessonOrder";
import { mergeProgress, summarize } from "./studentPractice";

const v1 = "11111111-1111-4111-8111-111111111111";
const v2 = "22222222-2222-4222-8222-222222222222";
const q1 = "33333333-3333-4333-8333-333333333333";
const q2 = "44444444-4444-4444-8444-444444444444";
const practice = { revision: "r1", format: "written" as const, hasSolution: true };
const steps = [
  { id: v1, kind: "video", item: { id: v1, kind: "topic", text: "", status: "done", title: "Speed" } },
  { id: v2, kind: "video", item: { id: v2, kind: "problem", text: "", status: "done" } },
  { id: "ex", kind: "exercise", title: "Exercise", questions: [
    { id: q1, text: "a", ready: true, practice },
    { id: q2, text: "b", ready: true, practice },
  ] },
] as unknown as LessonStep[];

test("summarize counts opened videos and current-revision answers", () => {
  const s = summarize(steps, {
    stepId: "ex", watched: { [v1]: true },
    responses: { [q1]: { revision: "r1", answer: "8 m/s" }, [q2]: { revision: "old", answer: "x" } },
  });
  assert.deepEqual(s, { videos: 2, watched: 1, questions: 2, answered: 1, finished: false, percent: 50, resumeTitle: "Exercise" });
});

test("summarize: finished lessons are 100% and untitled videos get a fallback", () => {
  const s = summarize(steps, { finished: true, stepId: v2 });
  assert.equal(s.percent, 100);
  assert.equal(s.resumeTitle, "Video 2");
  assert.equal(summarize([], {}).percent, 0);
});

test("mergeProgress keeps watched videos from both sides", () => {
  const merged = mergeProgress({ watched: { [v1]: true } }, { watched: { [v2]: true } });
  assert.deepEqual(merged.watched, { [v1]: true, [v2]: true });
});
