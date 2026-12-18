import assert from "node:assert/strict";
import test from "node:test";
import { TutorHandover } from "./tutorHandover";

const closes = (learner: string, tutor: string, drew = false) => {
  const h = new TutorHandover();
  h.said("Hi! What is unclear here?"); h.endTurn();
  if (learner) h.heard(learner, true);
  if (drew) h.drawn();
  h.said(tutor);
  return h.allowed();
};

test("the chat stays open when the tutor has only just answered", () => {
  assert.equal(closes("Why does light bend?", "Because it slows down in water."), false);
  assert.equal(closes("tell me about the normal", "It is a line at ninety degrees. Does that make sense, or shall we continue?"), false);
  assert.equal(closes("one more example", "A fish looks raised.", true), false);
  assert.equal(closes("okay but why", "Since its speed changes."), false);
  assert.equal(closes("wait, don't continue", "Sure, take your time."), false);
  assert.equal(closes("", "Let's continue."), false);
});

test("the chat closes when the learner is done or asks for the video", () => {
  assert.equal(closes("Okay, got it, thanks", "Great, let's get back to it!"), true);
  assert.equal(closes("haan samajh gaya", "Badhiya! Chalo aage badhte hain."), true);
  assert.equal(closes("Can we continue the video?", "Of course. Ready?"), true);
  assert.equal(closes("आगे बढ़ो", "चलो, आगे बढ़ते हैं।"), true);
  assert.equal(closes("চলো", "চলো, এগিয়ে যাই।"), true);
});

test("a new question after a goodbye clears the earlier answer", () => {
  const h = new TutorHandover();
  h.heard("Why "); h.heard("does it bend?"); h.said("It slows down. Make sense?"); h.endTurn();
  assert.equal(h.allowed(), false);
  h.heard("Yes, "); h.heard("thank you"); h.said("Great, back to the video!");
  assert.equal(h.allowed(), true);
});
