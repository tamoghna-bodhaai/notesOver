import assert from "node:assert/strict";
import { test } from "node:test";
import { localRoute, namedProblems, parseRoute, resolveAction, type Action, type Route } from "./chatRouting";

const r = (about: Route["about"], want: Route["want"]): Route => ({ about, want, pick: about === "listed" ? [1] : [] });

test("the request decides, and the mode settles the rest", () => {
  // [about, text, video, auto in chat, auto in video]
  const table: [Route["about"], Action, Action, Action, Action][] = [
    ["current", "answer", "propose", "answer", "answer"],
    ["listed", "answer", "propose", "answer", "switch"],
    ["new", "answer", "extract", "answer", "extract"],
    ["off_topic", "redirect", "redirect", "redirect", "redirect"],
  ];
  for (const [about, text, video, chat, vid] of table) {
    for (const mode of ["chat", "video"] as const) {
      assert.equal(resolveAction(r(about, "text"), mode), text, `${about} text ${mode}`);
      assert.equal(resolveAction(r(about, "video"), mode), video, `${about} video ${mode}`);
    }
    assert.equal(resolveAction(r(about, "auto"), "chat"), chat, `${about} auto chat`);
    assert.equal(resolveAction(r(about, "auto"), "video"), vid, `${about} auto video`);
  }
});

test("attached files are always something new", () => {
  assert.equal(resolveAction(r("current", "auto"), "video", true), "extract");
  assert.equal(resolveAction(r("off_topic", "auto"), "chat", true), "answer");
  assert.equal(resolveAction(r("current", "video"), "chat", true), "extract");
});

test("keyword routing covers the common requests when the router is down", () => {
  assert.deepEqual(localRoute("make it more detailed and slow paced", "video", 1, true), { about: "current", want: "video", pick: [] });
  assert.equal(localRoute("make a video of this", "chat", 1, false).want, "video");
  assert.equal(localRoute("just tell me the answer, no video", "video", 0, false).want, "text");
  assert.equal(localRoute("why does step 2 work?", "video", 1, true).want, "auto");
  assert.deepEqual(localRoute("now explain Q5", "video", 6, true), { about: "listed", want: "auto", pick: [4] });
  assert.equal(localRoute("what is entropy", "chat", 0, false).about, "new");
});

test("question numbers outside the list are ignored", () => {
  assert.deepEqual(namedProblems("do question 2 and Q9 and q2", 5), [1]);
});

test("a model's routing reply is checked", () => {
  assert.deepEqual(parseRoute({ about: "listed", want: "video", pick: [2, 99] }, 3), { about: "listed", want: "video", pick: [1] });
  assert.deepEqual(parseRoute({ about: "listed", pick: [] }, 3), { about: "current", want: "auto", pick: [] });
  assert.equal(parseRoute({ about: "banana" }, 3), null);
  assert.equal(parseRoute(null, 3), null);
});
