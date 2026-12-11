import assert from "node:assert/strict";
import { test } from "node:test";
import { fairPriority } from "./queue";

test("a teacher's first video goes ahead of another teacher's later batch items", () => {
  const firstSingle = fairPriority(0, false);
  const eighthBatchItem = fairPriority(7, true);
  assert.equal(firstSingle, 1);
  assert.ok(firstSingle < eighthBatchItem);
});

test("at the same load, a single video from the UI goes ahead of a batch item", () => {
  assert.ok(fairPriority(2, false) < fairPriority(2, true));
});

test("priority stays inside BullMQ's range", () => {
  assert.equal(fairPriority(10_000_000, true), 2_097_152);
  assert.equal(fairPriority(-3, false), 1);
});
