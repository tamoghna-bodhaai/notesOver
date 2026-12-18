// node --import tsx --test apps/web/lib/tutorDiagrams.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DIAGRAM_TYPES, MEDIA, diagramStrokes, needsTemplate } from "./tutorDiagrams";
import { readStep } from "./tutorBoard";
import { parseStroke, sketchProblem } from "./tutorSketch";
import { TutorPlayback } from "./tutorPlayback";

const strokes = (input: unknown) => {
  const r = diagramStrokes(input);
  assert.ok("strokes" in r, "error" in r ? r.error : "");
  return r.strokes.map(s => parseStroke(s)!);
};
const near = (a: number, b: number, by = 1.2) => assert.ok(Math.abs(a - b) < by, `${a} is not near ${b}`);
/** Angle from the vertical normal, in degrees. */
const fromNormal = ([x, y, a, b]: number[]) => Math.atan2(Math.abs(a - x), Math.abs(b - y)) * 180 / Math.PI;

test("every diagram stays drawable across its whole range, and stages only append", () => {
  const ranges: Record<string, object[]> = {
    refraction: ["air", "water", "glass", "diamond"].flatMap(from => ["air", "water", "glass", "diamond"].filter(to => to !== from).flatMap(to => [10, 35, 60].map(angle => ({ from, to, angle })))),
    apparent_depth: ["water", "glass", "diamond"].flatMap(from => ["Eel", "Seahorse", "Lobster"].map(object => ({ from, object }))),
    bent_pencil: [{}, { from: "glass" }], reflection: [20, 40, 60].map(angle => ({ angle })),
    incline: [20, 30, 45].flatMap(angle => [{ angle }, { angle, friction: false }]), pendulum: [15, 30, 45].map(angle => ({ angle })),
    projectile: [30, 45, 60, 70].map(angle => ({ angle })), right_triangle: [{}, { base: 12, height: 5, unit: "cm" }, { base: 1, height: 6 }, { base: 999999, height: 500000, unit: "km" }],
    convex_lens: [.3, .5, .7, 1.3, 1.5, 2, 3, 3.5].map(objectDistance => ({ objectDistance })),
  };
  for (const type of DIAGRAM_TYPES) for (const args of ranges[type]) {
    const all = diagramStrokes({ type, ...args });
    assert.ok("strokes" in all);
    assert.equal(sketchProblem(all.strokes), undefined, JSON.stringify({ type, ...args }));
    assert.ok(readStep({ kind: "show_note", note: "x", sketch: all.strokes }));
    const first = diagramStrokes({ type, ...args, stage: 1 });
    assert.ok("strokes" in first && first.strokes.length < all.strokes.length);
    assert.deepEqual(all.strokes.slice(0, first.strokes.length), first.strokes);
  }
});

test("rays obey Snell's law: away from the normal into air, towards it into water", () => {
  for (const [from, to, angle] of [["water", "air", 35], ["air", "water", 50], ["air", "glass", 30]] as const) {
    const [incoming, refracted] = strokes({ type: "refraction", from, to, angle }).filter(s => s.kind === "arrow").map(s => s.coords);
    near(fromNormal(incoming), angle);
    near(fromNormal(refracted), Math.asin(MEDIA[from] / MEDIA[to] * Math.sin(angle * Math.PI / 180)) * 180 / Math.PI);
    assert.equal(incoming[1] > 60, from === "water");        // water is drawn below air
    assert.equal(refracted[3] < 60, from === "water");       // and the ray crosses over
    assert.ok(refracted[2] > 80);
  }
  const reflected = strokes({ type: "refraction", from: "water", to: "air", angle: 60 }).filter(s => s.kind === "arrow")[1].coords;
  assert.ok(reflected[3] > 60, "beyond the critical angle the ray stays in the water");
});

test("the image is above the object, the eye is in air and a pencil bends at the surface", () => {
  const s = strokes({ type: "apparent_depth", object: "Fish" });
  const [object, image] = s.filter(x => x.kind === "circle").map(x => x.coords), surface = s[0].coords[1];
  assert.equal(object[0], image[0]);
  assert.ok(surface < image[1] && image[1] < object[1]);
  assert.ok(s.find(x => x.label === "Eye")!.coords[1] < surface);
  const pencil = strokes({ type: "bent_pencil" }), [above, seen] = pencil.filter(x => x.kind === "line" && x.color === "var(--yellow)").map(x => x.coords);
  assert.equal(above[3], pencil[1].coords[1]);
  assert.deepEqual(seen.slice(0, 2), above.slice(2));
  near((106 - 60) / (seen[3] - 60), MEDIA.water, .05);
});

test("lens images match 1/v = 1/f - 1/u", () => {
  for (const u of [1.5, 2, 3, .5]) {
    const s = strokes({ type: "convex_lens", objectDistance: u }), [o, i] = s.filter(x => x.kind === "arrow").map(x => x.coords);
    const f = s.find(x => x.kind === "circle")!.coords[0] - 80, v = i[0] - 80;
    near(1 / v, 1 / f - 1 / (80 - o[0]), .003);
    assert.equal(i[3] > i[1], u > 1); // real images are inverted
  }
});

test("impossible values explain themselves", () => {
  for (const bad of [null, { type: "prism" }, { type: "refraction", from: "air", to: "air" }, { type: "refraction", from: "oil" }, { type: "refraction", angle: "35" },
    { type: "pendulum", angle: 90 }, { type: "convex_lens", objectDistance: 1 }, { type: "right_triangle", base: 1, height: 100 }, { type: "bent_pencil", from: "constructor" }])
    assert.ok("error" in diagramStrokes(bad), JSON.stringify(bad));
});

const board = () => new TutorPlayback({ postMessage() {} }, () => {});
test("a rejected sketch is reported, then falls back to words the tutor knows are only words", () => {
  const p = board(), call = { name: "show_note", args: { note: "A plant cell", more: true, sketch: ["box 10 10 50 50", "arrow 80 -5 90 20"] } };
  assert.match(p.draw(call).error!, /Nothing was drawn.*command 2/);
  const second = p.draw(call);
  assert.equal(second.ok, true);
  assert.match(second.instruction!, /could NOT be drawn/);
  p.audio(new Float32Array(4));
  assert.equal(p.endTurn(), undefined, "no cue to animate a picture that isn't there");
  assert.equal(board().draw({ name: "show_note", args: { note: "A plant cell", sketch: ["cyan box 10 10 50 50"] } }).ok, true);
});

test("ray optics is only drawn from templates", () => {
  assert.ok(needsTemplate("Jab light water se air mein jaati hai, toh woh normal se away bend ho jaati hai."));
  assert.ok(!needsTemplate("The river bends near the old fort"));
  const args = { note: "Light bends as it leaves water" };
  assert.match(board().draw({ name: "show_note", args: { ...args, sketch: ["line 10 10 50 50"] } }).error!, /must use diagram/);
  const p = board();
  assert.equal(p.draw({ name: "show_note", args: { ...args, diagram: { type: "refraction", stage: 1 } } }).ok, true);
  p.audio(new Float32Array(4)); p.played(1);
  assert.match(p.endTurn()!, /next diagram stage/, "an early stage is continued even without more=true");
  assert.equal(p.draw({ name: "focus_step", args: { step: 1, caption: "Away from the normal", more: false, diagram: { stage: 2 } } }).ok, true);
  p.audio(new Float32Array(4));
  assert.equal(p.endTurn(), undefined);
});
