import { DIAGRAM_TYPES, MEDIA } from "./tutorDiagrams";
import { Type, type Schema, type Tool } from "@google/genai";

const string = (description: string): Schema => ({ type: Type.STRING, description });
const number: Schema = { type: Type.NUMBER };
const focus: Schema = { type: Type.INTEGER, description: "One-based point, sketch command or flow box to highlight. Yes and No follow the main boxes." };
const highlight = string("Exact LaTeX substring to colour, e.g. 10 or x^2. Include complete commands.");
const sketch: Schema = {
  type: Type.ARRAY,
  description: "Draw a small relevant chalk diagram for this specific explanation. Canvas 160 wide × 120 high, origin top left, y increases down. Use 2–20 commands. Leave margins and separate labels.",
  items: string("One command per string: line x1 y1 x2 y2 [x3 y3 ...] | dash x1 y1 x2 y2 | arrow x1 y1 x2 y2 | circle cx cy r (r 2 for a dot) | ellipse cx cy rx ry | box x y width height | curve x1 y1 controlX controlY x2 y2 | label x y short text (centered, max 14 characters). Optional prefix: white, blue, yellow, mint or red. No other commands exist. Example: yellow arrow 80 90 80 30"),
};
const diagram: Schema = {
  type: Type.OBJECT,
  description: "Accurate computed diagram. Always prefer this over sketch when a type fits; never send both. To animate, start at stage 1 with more=true, then call focus_step with the next stage or a new value.",
  properties: {
    type: { type: Type.STRING, enum: [...DIAGRAM_TYPES], description: "refraction: ray crossing a surface, stage 1 incoming ray, 2 refracted ray, 3 undeviated path. apparent_depth: object under water seen from air, stage 1 object, 2 ray to eye, 3 raised image. bent_pencil: stage 1 actual, 2 as seen. reflection: plane mirror, stages 1-2. incline: block on slope, stage 1 block, 2 weight, normal force and friction. pendulum: stage 1 swing, 2 weight and tension. projectile: stage 1 path and launch velocity, 2 velocity and gravity at the top. right_triangle: stage 1 legs, 2 hypotenuse. convex_lens: stage 1 object, 2 rays, 3 image. journey: movement along a straight line, for distance, displacement, speed or velocity; stage 1 first leg, then one stage per extra leg; the last stage also shows the net displacement." },
    stage: { type: Type.INTEGER, description: "How much to show, cumulative. Omit for the full diagram." },
    angle: { type: Type.NUMBER, description: "Degrees: incidence, slope, swing or launch angle." },
    from: { type: Type.STRING, enum: Object.keys(MEDIA), description: "Medium the light starts in, or that holds the object or pencil." },
    to: { type: Type.STRING, enum: Object.keys(MEDIA), description: "refraction: medium the light enters." },
    object: string("apparent_depth: object name, max 7 characters, e.g. Fish"),
    friction: { type: Type.BOOLEAN, description: "incline: false for a smooth slope." },
    positions: { type: Type.ARRAY, items: number, description: "journey: 2-4 positions in the order visited, e.g. [0, 10, 0] for 10 m out and back." },
    places: { type: Type.ARRAY, items: { type: Type.STRING }, description: "journey: name for each position, max 8 characters, e.g. Home, Shop, Home." },
    base: number, height: number, unit: string("right_triangle, journey: unit of length, max 3 characters"),
    objectDistance: { type: Type.NUMBER, description: "convex_lens: object distance in focal lengths, 0.3-0.7 or 1.3-3.5." },
  },
  required: ["type"],
};
// The full description is sent once: every tool's schema is re-read on every turn.
const diagramAgain: Schema = { type: Type.OBJECT, description: "Computed diagram, same fields as in show_note. Prefer over sketch.", required: ["type"],
  properties: Object.fromEntries(Object.entries(diagram.properties!).map(([key, { type, enum: values, items }]) => [key, { type, ...(values && { enum: values }), ...(items && { items }) }])) };
const diagramChange: Schema = { type: Type.OBJECT, description: "Only what changes in the diagram on this step, e.g. stage 2.",
  properties: { stage: { type: Type.INTEGER }, angle: number, objectDistance: number } };
const more: Schema = { type: Type.BOOLEAN, description: "True ONLY if another visual change is needed in this answer after explaining this stage." };
const common: Record<string, Schema> = {
  caption: string("Short teaching annotation, up to 80 characters."),
  fresh: { type: Type.BOOLEAN, description: "Start a clean page only for a new topic or replacement diagram." },
};
function visual(name: string, description: string, properties: Record<string, Schema>, required: string[]) {
  return { name, description, parameters: { type: Type.OBJECT, properties, required } };
}

// Shared by ephemeral session constraints and the browser connection.
export const TUTOR_TOOLS: Tool[] = [{ functionDeclarations: [
  { name: "resume_video", description: "Close the chat. Call ONLY after the learner has replied that they understand or want to continue. Never in the same turn as an answer or a question." },
  visual("show_math", "Write one equation immediately before explaining it.", {
    ...common, sketch, more: { type: Type.BOOLEAN, description: "True if further working is needed to answer this question. False for the last line." }, latex: string("One short KaTeX expression without dollar delimiters."), highlight,
  }, ["latex", "more"]),
  visual("show_example", "Start a clean board for a new example or analogy, including a different example of the same concept. Call before speaking.", {
    setup: string("New scenario and givens, up to 140 characters. Use digits for quantities."),
    outcomes: { type: Type.ARRAY, description: "One to three short consequences, comparisons or worked steps in spoken order.", items: string("One condition and result, up to 120 characters.") },
    caption: common.caption, diagram: diagramAgain, sketch,
  }, ["setup", "outcomes"]),
  visual("show_note", "Write a short key idea, rule or definition.", {
    ...common, diagram, sketch, more, note: string("Plain text, up to 180 characters."),
  }, ["note"]),
  visual("show_graph", "Plot a line through ordered samples. Include turning points. Use illustrative values only if clearly labelled.", {
    ...common, more, xLabel: string("Horizontal axis and units, max 24 characters"), yLabel: string("Vertical axis and units, max 24 characters"),
    points: { type: Type.ARRAY, description: "2 to 80 points with strictly increasing x", items: { type: Type.OBJECT, properties: { x: number, y: number }, required: ["x","y"] } },
    threshold: { type: Type.NUMBER, description: "Optional horizontal reference value" }, focus,
  }, ["xLabel", "yLabel", "points"]),
  visual("show_flow", "Draw a sequence. For a decision end with a question and give both outcomes.", {
    ...common, steps: { type: Type.ARRAY, description: "1 to 7 short boxes in order", items: string("Box label") },
    yes: string("Yes outcome"), no: string("No outcome"), focus,
  }, ["steps"]),
  visual("focus_step", "Animate or emphasize an existing visible step before speaking. Keep its original step number.", {
    step: { type: Type.INTEGER }, caption: common.caption, focus, highlight, more, diagram: diagramChange,
    sketch: {...sketch, description: "Entire next sketch on the same 160x120 canvas. Keep stroke order and types for smooth movement. Append new strokes at end."},
    note: string("Updated text for a show_note step, max 180 characters."),
    values: {type: Type.ARRAY, items:number, description:"Graph only: new y values at ALL existing x positions in order."},
    motion: {type:Type.STRING, enum:["accelerate","decelerate","linear"], description:"Sketch movement timing."},
    compare: {type:Type.BOOLEAN, description:"Leave a faint outline of the previous position for comparison."},
  }, ["step", "caption"]),
] }];

export const TUTOR_IDLE_MS = 20_000;
