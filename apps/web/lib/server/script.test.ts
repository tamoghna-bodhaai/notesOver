import assert from "node:assert/strict";
import { test } from "node:test";
import { budgetFor, examplesBlock } from "./script";

test("Standard keeps its cap; examples and ELI5 get ~30% more time and two more scenes", () => {
  const plain = budgetFor("medium", "intuitive");
  assert.deepEqual([plain.max, plain.words, plain.total, plain.examples], [7, "60-90", 600, false]);
  assert.match(plain.brief, /^STANDARD \(~4 min max\): .*first principles/);
  const ex = budgetFor("medium", "intuitive", true);
  assert.deepEqual([ex.max, ex.words, ex.total, ex.examples], [9, "80-115", 780, true]);
  assert.match(ex.brief, /^STANDARD \(~5 min max\)/);
  assert.equal(budgetFor("short", "eli5").examples, true, "ELI5 always has examples");
  assert.equal(budgetFor("short", "material", false).examples, false);
  assert.equal(budgetFor("nonsense", "intuitive").total, 600, "unknown depth falls back to Standard");
});

test("lesson worked examples become the example scenes", () => {
  assert.doesNotMatch(examplesBlock(), /worked examples from the lesson/);
  const block = examplesBlock([{ text: "A ball is dropped from 20 m.", answer: "2 s" }, { text: "The Moon orbits the Earth." }]);
  assert.match(block, /1\. A ball is dropped from 20 m\.\n   Answer: 2 s\n2\. The Moon orbits the Earth\./);
});
