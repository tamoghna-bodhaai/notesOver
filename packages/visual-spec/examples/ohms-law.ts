import type { VisualSpec } from "../src/types.ts";

/** Catalogue spec for concept `ohms-law` (CBSE 10 / ICSE 10 / CBSE 12 / ISC 12). */
export const ohmsLaw: VisualSpec = {
  version: 0,
  origin: { kind: "catalogue", conceptId: "ohms-law" },
  title: "Ohm's law and V–I graphs",
  audience: { grade: 10, language: "en", pace: "normal" },
  style: { theme: "dark-board", palette: { primary: "#4FC3F7", accent: "#FFB74D", negative: "#E57373" }, showCaptions: true },
  scenes: [
    {
      id: "circuit",
      title: "The setup",
      renderer: "manim",
      narration: "Here's a simple circuit: a cell, a resistor, an ammeter in series and a voltmeter across the resistor.",
      beats: [{ text: "Here's a simple circuit:", cue: ["show-circuit"] }, { text: "an ammeter in series and a voltmeter across the resistor.", cue: ["hl-meters"] }],
      objects: [{
        id: "ckt", type: "circuit", at: { anchor: "center" },
        elements: [
          { id: "cell", kind: "cell", from: "a", to: "b", value: "1.5 V" },
          { id: "R", kind: "resistor", from: "b", to: "c", value: "R" },
          { id: "A", kind: "ammeter", from: "c", to: "a" },
          { id: "V", kind: "voltmeter", from: "b", to: "c" },
        ],
      }],
      steps: [
        { id: "show-circuit", action: "show", targets: ["ckt"] },
        { id: "hl-meters", action: "highlight", targets: ["ckt.A", "ckt.V"] },
        { id: "current", action: "flow", targets: ["ckt"], params: { particles: 10 } },
      ],
    },
    {
      id: "graph",
      title: "V against I",
      renderer: "manim",
      narration: "Double the voltage and the current doubles. Plot them and you get a straight line through the origin... its slope is the resistance.",
      beats: [{ text: "Plot them", cue: ["axes", "pts"] }, { text: "a straight line through the origin...", cue: ["line"] }, { text: "its slope is the resistance.", cue: ["slope"] }],
      objects: [
        { id: "ax", type: "axes", x: { label: "I", range: [0, 0.5], step: 0.1, unit: "A" }, y: { label: "V", range: [0, 6], step: 1, unit: "V" } },
        { id: "pts", type: "plot", on: "ax", points: [[0.1, 1.2], [0.2, 2.4], [0.3, 3.6], [0.4, 4.8]] },
        { id: "line", type: "plot", on: "ax", fn: "12*x", domain: [0, 0.45], color: "primary" },
        { id: "law", type: "math", tex: "V = IR", at: { anchor: "right", of: "ax", gap: 0.5 } },
      ],
      steps: [
        { id: "axes", action: "show", targets: ["ax"] },
        { id: "pts", action: "show", targets: ["pts"], withPrevious: false },
        { id: "line", action: "trace", targets: ["line"] },
        { id: "slope", action: "show", targets: ["law"], params: { slopeTriangle: { on: "line", from: 0.1, to: 0.3 } } },
      ],
    },
  ],
};
