import assert from "node:assert/strict";
import { test } from "node:test";
import type { Scene, Video } from "./types";
import { stageLine, videoProgress, videoStatusLine } from "./videoProgress";

const scenes = (...status: Scene["status"][]) => status.map((s, idx) => ({ idx, title: `S${idx}`, narration: "", duration: 8, status: s }));
const video = (v: Partial<Video> = {}) => ({ status: "running", stage: "planning", scenes: scenes("pending", "pending"), startedAt: 0, etaSeconds: 420, ...v }) as Video;

test("progress only moves forward through the stages", () => {
  const steps = [video(), video({ stage: "script" }), video({ stage: "voicing" }), video({ stage: "animating" }), video({ stage: "animating", scenes: scenes("done", "pending") }), video({ stage: "animating", scenes: scenes("done", "done") }), video({ stage: "finalizing" })]
    .map((v) => videoProgress(v, 0).pct);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  assert.ok(steps.at(-1)! < 100);
});

test("the status never shows scene counts or pipeline names", () => {
  for (const stage of ["understanding", "planning", "script", "voicing", "animating", "finalizing"] as const) {
    assert.doesNotMatch(`${videoProgress(video({ stage }), 0).line} ${stageLine(stage)}`, /\d|scene|render|voic/i);
  }
});

test("time left is rounded up, and an overdue or retrying video is just slow", () => {
  assert.equal(videoStatusLine(video(), 0), "Growing · About 7 min left");
  assert.equal(videoStatusLine(video(), 400_000), "Growing · Less than a minute left");
  assert.deepEqual([videoProgress(video(), 500_000).slow, videoStatusLine(video(), 500_000)], [true, "Still growing"]);
  assert.equal(videoProgress(video({ stage: "animating", scenes: scenes("retrying") }), 0).slow, true);
});

test("a restored video with no estimate doesn't claim one", () => {
  const p = videoProgress(video({ etaSeconds: 0 }), 9_999_999);
  assert.equal(p.time, null);
  assert.equal(p.slow, false);
  assert.equal(videoStatusLine(video({ etaSeconds: 0 }), 9_999_999), "Growing");
});

test("videos that need the teacher say so", () => {
  assert.equal(videoStatusLine(video({ stage: "review" }), 0), "Script ready to check");
  assert.equal(videoStatusLine(video({ stage: "review", verificationIssue: "x" }), 0), "Can you check the answer?");
});
