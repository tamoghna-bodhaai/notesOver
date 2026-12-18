import assert from "node:assert/strict";
import { test } from "node:test";
import { momentsIn } from "./TutorPanel";

const m = { scenes: [{ title: "The Big Question" }, { title: "Two Contracts" }, { title: "Linked Values" }, { title: "Use With Care" }], starts: [0, 30, 60, 110], onSeek: () => {} };

test("a reply that names a scene, a scene number or a time links to that moment", () => {
  assert.deepEqual(momentsIn(`Yaad karo "Linked Values" wala part`, m), [{ t: 60, label: "Linked Values" }]);
  assert.deepEqual(momentsIn("As we saw in scene 2, both sides are bound.", m), [{ t: 30, label: "Two Contracts" }]);
  assert.deepEqual(momentsIn("Look again at 1:05 on screen.", m), [{ t: 65, label: "Linked Values" }]);
});

test("a reply with no reference gets no links, and repeats collapse", () => {
  assert.deepEqual(momentsIn("Does that make sense, or shall we continue the video?", m), []);
  assert.equal(momentsIn("Linked Values, scene 3, and Linked Values again", m).length, 1);
  assert.deepEqual(momentsIn("Go back to scene 2 and see the step at 0:40.", m), [{ t: 40, label: "Two Contracts" }]);
});
