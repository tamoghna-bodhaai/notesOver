import type { VisualSpec } from "../src/types.ts";

/** Catalogue spec for `photosynthesis-overview`: an svg-motion process visual, not Manim. */
export const photosynthesis: VisualSpec = {
  version: 0,
  origin: { kind: "catalogue", conceptId: "photosynthesis-overview" },
  title: "Photosynthesis: inputs and outputs",
  audience: { grade: 10, language: "en", pace: "normal" },
  style: { theme: "light-paper", palette: { positive: "#43A047", accent: "#FDD835" }, showCaptions: true },
  scenes: [{
    id: "leaf-io",
    title: "What goes in, what comes out",
    renderer: "svg-motion",
    narration: "Sunlight hits the leaf. Carbon dioxide enters through the stomata, water rises from the roots, and out comes glucose and oxygen.",
    beats: [
      { text: "Sunlight hits the leaf.", cue: ["sun"] },
      { text: "Carbon dioxide enters through the stomata,", cue: ["co2"] },
      { text: "water rises from the roots,", cue: ["h2o"] },
      { text: "and out comes glucose and oxygen.", cue: ["out"] },
    ],
    objects: [
      { id: "leaf", type: "diagram", asset: "bio/leaf-cross-section", parts: [{ id: "stomata", label: "Stomata" }, { id: "xylem", label: "Xylem" }, { id: "chloroplast", label: "Chloroplast" }] },
      { id: "eq", type: "math", tex: "6CO_2 + 6H_2O \\xrightarrow{light} C_6H_{12}O_6 + 6O_2", at: { anchor: "bottom" } },
    ],
    steps: [
      { id: "show", action: "show", targets: ["leaf"] },
      { id: "sun", action: "flow", targets: ["leaf.chloroplast"], params: { particle: "photon", from: "top" } },
      { id: "co2", action: "flow", targets: ["leaf.stomata"], params: { particle: "CO2", direction: "in" } },
      { id: "h2o", action: "flow", targets: ["leaf.xylem"], params: { particle: "H2O", direction: "up" } },
      { id: "out", action: "flow", targets: ["leaf.stomata"], params: { particle: "O2", direction: "out" } },
      { id: "eqn", action: "show", targets: ["eq"], withPrevious: true },
    ],
  }],
};
