import assert from "node:assert/strict";
import { test } from "node:test";
import type { BookItem } from "../corpus";
import { candidates, linkAnswers, passagesFrom, pieces, sliceItems, takePicks, withoutLabel, type FoundItem } from "./corpusItems";
import { passageIssue, withPassages } from "./sourcePrompt";

const cut = (text: string) => pieces(text).map((p) => text.slice(p.from, p.to).trim());
const ref = { corpusId: "c", name: "Book", label: "", heading: "H", pageStart: 1, pageEnd: 1 };
const found = (id: string, item: Partial<BookItem>): FoundItem => ({ id, ref, kind: "question", label: "", text: id, ...item });

test("pieces cover the text in order and never split maths or decimals", () => {
  const text = "A wire carries 3.7 A. Here $x = 2. y = 3$ holds.\n1. First? 2. Second.\n(a) one (b) two";
  assert.deepEqual(cut(text), ["A wire carries 3.7 A.", "Here $x = 2. y = 3$ holds.", "1.", "First?", "2.", "Second.", "(a) one", "(b) two"]);
  assert.equal(pieces(text).map((p) => text.slice(p.from, p.to)).join(""), text);
});

test("items are exact slices without their printed label", () => {
  const text = "Example 4.1 Find $R$ if $V = 2$ V.\nSolution: $R = 4$.\nSo it is 4.";
  const n = pieces(text).length;
  const [item] = sliceItems(text, pieces(text), 10, [{ kind: "example", label: "Example 4.1", text: [10, 10 + n - 3], solution: [10 + n - 2, 10 + n - 1], standalone: true }]);
  assert.deepEqual(item, { kind: "example", label: "Example 4.1", text: "Find $R$ if $V = 2$ V.", solution: "$R = 4$.\nSo it is 4." });
  assert.equal(withoutLabel("3.7 A flows.", "3"), "3.7 A flows.", "a value is not a label");
});

test("a single piece can be given as one number, and a law keeps its name", () => {
  const text = "Ohm's law: V is proportional to I.";
  assert.deepEqual(sliceItems(text, pieces(text), 1, [{ kind: "law", label: "Ohm's law", text: [1] }]), [{ kind: "law", label: "Ohm's law", text }]);
});

test("pointers outside the section, or into the solution, are dropped; figure questions are marked", () => {
  const text = "1. What is shown in Fig. 2?\n2. Why?";
  const p = pieces(text);
  assert.deepEqual(sliceItems(text, p, 1, [{ kind: "question", text: [1, 99] }, { kind: "question", text: [0, 1] }, { kind: "example", text: [1, 3], solution: [2, 3] }, { kind: "poem", text: [1, 1] }, null]), []);
  assert.equal(sliceItems(text, p, 1, [{ kind: "question", label: "1.", text: [1, 3] }])[0].partial, true);
});

test("printed choices are taken apart exactly", () => {
  const text = "5. Unit of resistance?\n(a) volt (b) ohm\n(c) ampere (d) watt";
  const p = cut(text), at = (s: string) => p.findIndex((x) => x.startsWith(s)) + 1;
  const [q] = sliceItems(text, pieces(text), 1, [{ kind: "question", label: "5.", text: [1, p.length], options: ["(a)", "(b)", "(c)", "(d)"].map((s) => [at(s), at(s)]) }]);
  assert.deepEqual([q.text, q.options], ["Unit of resistance?", ["volt", "ohm", "ampere", "watt"]]);
});

test("a printed answer is linked only when its number is unique", () => {
  const q = (label: string): BookItem => ({ kind: "question", label, text: "Q" }), a = (label: string, text: string): BookItem => ({ kind: "answer", label, text });
  const all = [q("1."), q("2."), q("2)"), a("1", "5 A"), a("2", "6 A")];
  assert.deepEqual(linkAnswers(all.slice(0, 3), all).map((i) => i.answer), ["5 A", undefined, undefined]);
});

test("practice never gets solved examples, and questions already in the lesson are skipped", () => {
  const items = [found("q1", {}), found("q2", {}), found("q3", { partial: true }), found("e1", { kind: "example", solution: "s" })];
  const taken = (t: string) => t === "q2";
  assert.deepEqual(candidates(items, "exercise", taken).map((i) => i.id), ["q1"]);
  assert.deepEqual(candidates(items, "example", taken).map((i) => i.id), ["e1", "q1"]);
});

test("picked questions keep the printed text, answer and solution whatever the model says", () => {
  const counts = { conceptCheck: 1, apply: 1, explain: 0, transfer: 0 };
  const list = [found("ex", { text: "Find R.", solution: "printed", answer: "4" }), found("mcq", { text: "Unit?", options: ["volt", "ohm", "ampere", "watt"], answer: "(b)" }), found("more", {})];
  const picks = [{ question: 1, type: "apply", answer: "9", steps: ["invented"] }, { question: 2, type: "conceptCheck", answer: "A", steps: ["why"] }, { question: 3, type: "apply", answer: "1", steps: ["over the count"] }, { question: 99, type: "apply" }];
  const [first, second] = takePicks([{ scope: "", counts, candidates: list }, { scope: "", counts, candidates: list }], [{ number: 1, picks }, { number: 2, picks: [picks[0]] }]);
  assert.deepEqual(first.map(({ text, answer, solution }) => [text, answer, solution]), [["Find R.", "4", "printed"], ["Unit?\n\nA) volt\nB) ohm\nC) ampere\nD) watt", "B) ohm", "why"]]);
  assert.deepEqual(second, [], "one question isn't used for two topics");
});

test("a script is held to the passages it uses, and definitions reach the screen exactly", () => {
  const passages = passagesFrom([found("d", { kind: "law", text: "V is proportional to I." }), found("e", { kind: "example", text: "It draws 3.7 A at 222 V.", solution: "60" }), found("big", { kind: "example", text: "x".repeat(20_000), solution: "s" })]);
  assert.deepEqual(passages.map((p) => p.id), ["D1", "E1"]);
  const scene = (visual: string, uses: string[]) => ({ visual, narration: "", uses });
  assert.match(passageIssue(passages, [scene("a wire", [])])!, /definitions/);
  assert.match(passageIssue(passages, [scene("5 A at 222 V", ["D1", "E1"])])!, /3\.7/);
  assert.equal(passageIssue(passages, [scene("3.7 A, 222 V", ["D1", "E1"])]), null);
  const out = withPassages(passages, [scene("A wire.", ["D1"]), scene("Recap.", ["D1"])]);
  assert.deepEqual(out.map((s) => s.visual), ['A wire. Show this wording on screen exactly: "V is proportional to I."', "Recap."]);
});
