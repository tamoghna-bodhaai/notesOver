import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStudentAnswer, describeStudentQuestion } from "./studentAnswers";
import { mergeProgress } from "../studentPractice";

const published = new Date("2026-12-10T12:00:00Z");
const motion = {
  text: "What is the cyclist’s average speed?",
  answer: "8 m/s",
  solution: "Divide distance by time.",
};
const choices = {
  text: "Choose the unit of speed.\n\nA) m\nB) m/s\nC) s\nD) m/s²",
  answer: "B) m/s",
  solution: null,
};

test("checks supported quantities and equivalent units without exposing the answer", () => {
  assert.deepEqual(describeStudentQuestion(motion, published), {
    text: motion.text,
    practice: { format: "number", revision: published.toISOString(), hasSolution: true },
  });
  assert.equal(checkStudentAnswer(motion, "8 m/s"), "correct");
  assert.equal(checkStudentAnswer(motion, "28.8 km/h"), "correct");
  assert.equal(checkStudentAnswer(motion, "10 m/s"), "incorrect");
  assert.equal(checkStudentAnswer(motion, "8"), "unrecognized");
  assert.equal(checkStudentAnswer(motion, "8 kg"), "unrecognized");
});

test("recognizes a multiple-choice key only when the marked option matches", () => {
  const description = describeStudentQuestion(choices, published);
  assert.equal(description.text, "Choose the unit of speed.");
  assert.deepEqual(description.practice.choices, ["m", "m/s", "s", "m/s²"]);
  assert.equal(checkStudentAnswer(choices, "B"), "correct");
  assert.equal(checkStudentAnswer(choices, "D"), "incorrect");

  const edited = { ...choices, answer: "B) s" };
  assert.equal(describeStudentQuestion(edited, published).practice.format, "written");
  assert.equal(checkStudentAnswer(edited, "B"), undefined);
});

test("leaves explanations and ambiguous quantities for self-check", () => {
  const explanation = { ...motion, exerciseType: "explain" as const };
  assert.equal(checkStudentAnswer(explanation, "8 m/s"), undefined);
  assert.equal(describeStudentQuestion({ ...motion, answer: "About 8 m/s" }, published).practice.format, "written");
  assert.equal(checkStudentAnswer({ ...motion, answer: "8 furlongs/week" }, "8 furlongs/week"), undefined);
});

test("progress patches preserve answers and completion outside the patch", () => {
  const response = { revision: published.toISOString(), answer: "8 m/s", feedback: "correct" as const };
  const progress = mergeProgress({ stepId: "worksheet", finished: true, responses: { first: response } }, { stepId: "video" });
  assert.deepEqual(progress, { stepId: "video", finished: true, responses: { first: response } });
  assert.deepEqual(mergeProgress(progress, { responses: { second: { ...response, answer: "9 m/s" } } }).responses,
    { first: response, second: { ...response, answer: "9 m/s" } });
});
