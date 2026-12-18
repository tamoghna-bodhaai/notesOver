// node --import tsx --test apps/web/lib/tutorBoard.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { liveBoard, formula, readStep, rowsAt, type BoardStep } from "./tutorBoard";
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

test("a new example replaces previous work and can also open the first board", () => {
  const first: BoardStep = {kind:"show_note",note:"Wheat contract"};
  const example = readStep({kind:"show_example",setup:"Coffee beans",outcomes:["Fixed price"]});
  assert.ok(example);
  assert.equal(rowsAt([first,example]).rows.length,1);
  assert.equal(rowsAt([first,example],1).rows[0].drawing,first);
  assert.equal(readStep({kind:"show_example",setup:"Invalid",outcomes:[]}),undefined);
  for (const steps of [[],[first]]) {
    const shown = liveBoard(steps, [
      {who:"you",text:"Give me a different example than the current one."},
      {who:"tutor",text:"A coffee shop locks in a price. Does that make sense?"}
    ]);
    assert.deepEqual(rowsAt(shown).rows.map(r=>r.drawing),[{kind:"show_note",fresh:true,note:"A coffee shop locks in a price."}]);
  }
  assert.deepEqual(liveBoard([], [{who:"tutor",text:"Hello!"}]),[]);
});

test("a missing fresh flag is repaired only on the first line of the new example", () => {
  const drawings: BoardStep[]=[];
  const playback = new TutorPlayback({postMessage(){}}, c=>{ if ("drawing" in c) drawings.push(c.drawing); });
  playback.learnerQuestion("Another example please");
  for (const key of [1,2]) {
    playback.draw({name:"show_note",args:{note:String(key)}});
    playback.audio(new Float32Array(128));
    playback.played(key);
  }
  assert.equal(rowsAt(drawings).rows.length,2);
  assert.equal(drawings[0].kind==="show_note" && drawings[0].fresh,true);
});

test("custom diagrams survive history and focus without subject lookup", () => {
  const sketch = ["mint ellipse 80 60 52 39","yellow circle 85 60 12","arrow 10 10 70 55","label 40 10 केंद्रक"];
  for (const step of [
    {kind:"show_note",note:"Inside a cell"}, {kind:"show_math",latex:"A=\\pi r^2"},
    {kind:"show_example",setup:"Unseen subject",outcomes:["Observe"]},
  ]) {
    const parsed = readStep(JSON.parse(JSON.stringify({...step,sketch})));
    assert.ok(parsed);
    const d = rowsAt([parsed,{kind:"focus_step",step:1,caption:"Look here"}]).rows[0].drawing;
    assert.deepEqual("sketch" in d && d.sketch,sketch);
  }
});

test("invalid or excessive sketches leave the original teaching text usable", () => {
  const note = {kind:"show_note",note:"Observe the outline"};
  for (const sketch of [["circle 80 60 500"], ["line 0 0 10 10","<script>"], ["label 10 10 x"], ["arrow NaN 1 2 3"],
    ["box 100 20 90 10"], ["line 0 0 1"], Array(21).fill("circle 50 50 10"), {svg:"<svg/>"}]) {
    assert.deepEqual(readStep({...note,sketch}),{...note,sketch:undefined});
  }
});

test("animation edits use the original step and only advance on audio", () => {
  const shown: BoardStep[] = [];
  const p = new TutorPlayback({postMessage(){}},cue=>{ if ("drawing" in cue) shown.push(cue.drawing); });
  const first = ["line 0 100 160 100","circle 50 20 8"];
  const last = [first[0],"circle 50 92 8","arrow 70 20 70 90"];
  p.draw({name:"show_note",args:{note:"Raised",sketch:first,more:true}});
  assert.equal(p.endTurn(),undefined);
  p.audio(new Float32Array(16));
  assert.match(p.endTurn()! ,/focus_step on step 1/);
  const update = {name:"focus_step",args:{step:1,caption:"Falling",sketch:last,focus:2,compare:true,note:"Down"}};
  assert.ok(p.draw({...update,args:{...update.args,focus:4}}).error);
  assert.equal(p.draw(update).step,1);
  p.played(1);
  assert.equal(shown.length,1);
  p.audio(new Float32Array(16));
  p.played(2);
  const row = rowsAt(shown).rows[0];
  assert.equal(row.step,1);
  assert.equal(row.compare,true);
  assert.deepEqual(row.previous,rowsAt(shown,1).rows[0].drawing);
  assert.ok(row.drawing.kind === "show_note" && row.drawing.note === "Down");
  assert.deepEqual(row.drawing.sketch,last);
  p.draw(update);
  p.interrupt();
  p.played(3);
  assert.equal(shown.length,2);
});

test("graph transformations preserve x and reject mismatched values", () => {
  const graph: BoardStep = {kind:"show_graph",xLabel:"x",yLabel:"y",points:[{x:-1,y:1},{x:0,y:0},{x:1,y:1}]};
  const edit: BoardStep = {kind:"focus_step",step:1,values:[2,0,2],caption:"Narrower"};
  const changed = rowsAt([graph,edit]).rows[0].drawing;
  assert.ok(changed.kind==="show_graph");
  assert.deepEqual(changed.points,[{x:-1,y:2},{x:0,y:0},{x:1,y:2}]);
  assert.equal(rowsAt([graph,{...edit,values:[2,0]}]).rows[0].drawing,graph);
  assert.equal(rowsAt([graph,{...edit,sketch:["circle 30 30 10"]}]).rows[0].drawing,graph);
});
