import assert from "node:assert/strict";
import { test } from "node:test";
import { completionFor, parseOfferVideo, parseSuggestions } from "./chatSuggestions";

test("keeps three short, different, plain messages", () => {
  assert.deepEqual(parseSuggestions({ suggestions: ["Why sin and not cos?", "why sin and not cos?", "What is $x^2$?", 4, "", "a".repeat(81), "One", "Two", "Three"] }), ["Why sin and not cos?", "One", "Two"]);
  assert.deepEqual(parseSuggestions(null), []);
  assert.deepEqual(parseSuggestions({ suggestions: "no" }), []);
});

test("a video is offered only on a clear yes", () => {
  assert.equal(parseOfferVideo({ video: true }), true);
  for (const out of [null, {}, { video: false }, { video: "false" }, { video: "true" }, { suggestions: ["One"] }]) assert.equal(parseOfferVideo(out), false);
});

test("an empty box offers the chosen suggestion, and wraps around", () => {
  assert.equal(completionFor("", ["a", "b"], 3), "b");
  assert.equal(completionFor("", []), null);
});

test("typing completes only a suggestion that continues the text", () => {
  const s = ["Make a shorter version", "Why does the rule wait?"];
  assert.equal(completionFor("why do", s), "Why does the rule wait?");
  assert.equal(completionFor("why not", s), null);
  assert.equal(completionFor("Make a shorter version", s), null);
});
