import { applyOps } from "../src/edit.ts";
import { ohmsLaw } from "./ohms-law.ts";

const assert = (c: unknown, m: string) => { if (!c) throw new Error(m); console.log("ok -", m); };

// "Say it in Hinglish-friendly simpler words for scene 2" → narration only.
let r = applyOps(ohmsLaw, [{ op: "replace", path: "/scenes/@graph/narration", value: "Voltage double karo, current bhi double." }]);
assert(r.changedScenes.length === 0 && r.narrationOnly.join() === "graph", "narration edit re-voices one scene, re-renders none");

// "Use a 9 V battery and make the line orange" → only the scenes that show those objects.
r = applyOps(ohmsLaw, [
  { op: "replace", path: "/scenes/@circuit/objects/@ckt/elements/@cell/value", value: "9 V" },
  { op: "replace", path: "/scenes/@graph/objects/@line/color", value: "accent" },
]);
assert(r.changedScenes.join() === "circuit,graph", "visual edits re-render exactly the touched scenes");

// Reordering keeps ids, so no re-render.
r = applyOps(ohmsLaw, [{ op: "move", from: "/scenes/@graph", path: "/scenes/0" }]);
assert(r.changedScenes.length === 0 && r.spec.scenes[0].id === "graph", "reordering scenes reuses every render");

// Theme change invalidates everything.
r = applyOps(ohmsLaw, [{ op: "replace", path: "/style/theme", value: "light-paper" }]);
assert(r.changedScenes.length === 2, "global style change re-renders all scenes");
assert(ohmsLaw.style.theme === "dark-board", "original spec is not mutated");
