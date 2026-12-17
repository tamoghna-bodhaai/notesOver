// node --import tsx --test apps/web/lib/tutorBoard.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { formula, readStep, rowsAt, type BoardStep } from "./tutorBoard";
import { TutorPlayback } from "./tutorPlayback";

test("reject malformed tool and history data", () => {
  const graph = { kind:"show_graph", xLabel:"t", yLabel:"v" };
  for (const bad of [
    { kind:"show_math", latex:"\\frac{" },
    { kind:"show_math", latex:"$x$" },
    { kind:"show_flow", steps:["A"], no:"B" },
    { kind:"show_flow", steps:["A"], focus:2 },
    { ...graph, points:[{x:0,y:1},{x:0,y:2}] },
    { ...graph, points:[{x:0,y:1},{x:1,y:Infinity}] },
    { kind:"show_note", note:" ".repeat(500) },
    { kind:"unknown" },
  ]) assert.equal(readStep(bad), undefined);
  assert.match(formula("v=10t","10"), /FFFF00/i);
  assert.equal(formula("\\frac{2}{3}", "frac"), formula("\\frac{2}{3}"));
  assert.match(formula("\\frac{a}{b}", "a"), /FFFF00/i);
});

test("focus and page changes leave prior review frames intact", () => {
  const steps: BoardStep[] = [
    { kind:"show_math", latex:"v=u+at", caption:"Velocity" },
    { kind:"focus_step", step:1, caption:"Initial speed", highlight:"u" },
    { kind:"show_note", fresh:true, note:"New page" },
  ];
  assert.equal(rowsAt(steps,2).rows[0].drawing.caption,"Initial speed");
  assert.equal(rowsAt(steps,1).rows[0].drawing.caption,"Velocity");
  assert.deepEqual(rowsAt(steps).rows.map(r=>r.step),[3]);
});

test("prevent silent batches and ignore stale worklet acknowledgements after cancellation", () => {
  const sent: unknown[] = [], revealed: unknown[] = [];
  const playback = new TutorPlayback({postMessage:(message:unknown)=>sent.push(message)}, cue=>revealed.push(cue));
  const call = { name:"show_note", args:{note:"First"}, id:"a" };
  assert.equal(playback.draw(call).step,1);
  assert.ok(playback.draw(call).error);
  playback.transcript("first");
  assert.equal(sent.length,0);
  playback.audio(new Float32Array(8));
  assert.deepEqual(sent.slice(0,2),[{cue:1},{cue:2}]);
  playback.cancelled(["a"]);
  assert.equal(sent.at(-1),"flush");
  playback.played(1);
  playback.played(2);
  assert.equal(revealed.length,0);
  assert.equal(playback.draw({...call,id:"b"}).step,1);
  playback.audio(new Float32Array(8));
  playback.played(3);
  assert.equal(revealed.length,1);
  assert.ok(playback.draw({name:"focus_step",args:{step:9,caption:"Bad"}}).error);
});

test("a tool-only Gemini turn never reveals a line or requests the next one", () => {
  const sent: unknown[] = [];
  const playback = new TutorPlayback({postMessage:(m:unknown)=>sent.push(m)},()=>{});
  const first = {name:"show_math", args:{latex:"v=u+at", more:true}};
  playback.draw(first);
  assert.equal(playback.endTurn(),undefined);
  assert.deepEqual(sent,[]);
  playback.transcript("Use the velocity formula");
  playback.audio(new Float32Array(128));
  assert.deepEqual(sent.slice(0,2),[{cue:1},{cue:2}]);
  assert.match(playback.endTurn() ?? "",/next line/);
  assert.equal(playback.endTurn(),undefined);
  playback.draw({name:"show_math",args:{latex:"v=6",more:false}});
  playback.audio(new Float32Array(128));
  assert.equal(playback.endTurn(),undefined);
  playback.draw(first);
  playback.audio(new Float32Array(128));
  playback.interrupt();
  assert.equal(playback.endTurn(),undefined);
});
