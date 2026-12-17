import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_INSTRUCTIONS, parseProposal, proposalInstructions } from "./videoProposal";

const defaults = { length: "medium", style: "intuitive", narrator: "hinglish-m" } as const;

test("a proposal is clamped to what the pipeline supports", () => {
  const p = parseProposal({ problem: 2, problemText: "ignored", title: "T", length: "epic", style: "rigorous", suggestions: [
    { label: "One idea per scene", instruction: "One idea per scene", on: true },
    { label: "one idea per scene", instruction: "duplicate", on: true },
    { label: "", instruction: "no label" }, { label: "No instruction" },
  ] }, 3, defaults);
  assert.equal(p.problemIndex, 1);
  assert.equal(p.problemText, undefined);
  assert.equal(p.length, "medium");
  assert.equal(p.style, "rigorous");
  assert.equal(p.narrator, "hinglish-m");
  assert.deepEqual(p.suggestions, [{ id: "s1", label: "One idea per scene", instruction: "One idea per scene", on: true }]);
});

test("a requested language switches the narrator and keeps the gender", () => {
  assert.equal(parseProposal({ problem: 1, language: "hindi" }, 1, defaults).narrator, "hindi-m");
  assert.equal(parseProposal({ problem: 1, language: "french" }, 1, defaults).narrator, "hinglish-m");
  assert.equal(parseProposal({ problem: 1, language: "hinglish" }, 1, defaults).narrator, "hinglish-m");
});

test("an unlisted problem needs its own statement", () => {
  assert.equal(parseProposal({ problem: 9, problemText: "Why is the sky blue?" }, 3, defaults).problemText, "Why is the sky blue?");
  assert.throws(() => parseProposal({ problem: 9 }, 3, defaults), /what the video should explain/);
});

test("only chosen suggestions reach the script writer, and a full proposal fits the limit", () => {
  const s = (on: boolean, instruction: string) => ({ id: instruction, label: instruction, instruction, on });
  assert.equal(proposalInstructions({ instructions: "Go slowly.", suggestions: [s(true, "A"), s(false, "B")] }), "Go slowly.\n- A");
  const p = parseProposal({ problem: 1, instructions: "x".repeat(900), suggestions: Array.from({ length: 8 }, (_, i) => ({ label: `L${i}`, instruction: `${i}`.repeat(300), on: true })) }, 1, defaults);
  const out = proposalInstructions(p);
  assert.ok(out.length <= MAX_INSTRUCTIONS);
  assert.equal(out.split("\n").length, 6);
});

test("ELI5 and examples survive parsing; unknown values fall back", () => {
  const p = parseProposal({ problem: 1, style: "eli5", examples: true }, 1, defaults);
  assert.equal(p.style, "eli5");
  assert.equal(p.examples, true);
  const q = parseProposal({ problem: 1, style: "toddler", examples: "yes" }, 1, { ...defaults, examples: true });
  assert.equal(q.style, "intuitive");
  assert.equal(q.examples, true);
  assert.equal(parseProposal({ problem: 1 }, 1, defaults).examples, false);
});
