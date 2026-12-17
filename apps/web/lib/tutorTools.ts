import { Type, type Schema, type Tool } from "@google/genai";

const string = (description: string): Schema => ({ type: Type.STRING, description });
const number: Schema = { type: Type.NUMBER };
const focus: Schema = { type: Type.INTEGER, description: "One-based point or box to highlight. Yes and No follow the main boxes." };
const highlight = string("Exact LaTeX substring to colour, e.g. 10 or x^2. Include complete commands.");
const sketch: Schema = {
  type: Type.ARRAY,
  description: "Draw a small relevant chalk diagram for this specific explanation. Canvas 160 wide × 120 high, origin top left, y increases down. Use 2–12 commands. Leave margins and separate labels.",
  items: string("One command per string: line x1 y1 x2 y2 [x3 y3 ...] | arrow x1 y1 x2 y2 | circle cx cy r | ellipse cx cy rx ry | box x y width height | curve x1 y1 controlX controlY x2 y2 | label x y short text (centered, max 14 characters). Optional prefix: white, blue, yellow, mint or red. Example: yellow arrow 80 90 80 30"),
};
const common: Record<string, Schema> = {
  caption: string("Short teaching annotation, up to 80 characters."),
  fresh: { type: Type.BOOLEAN, description: "Start a clean page only for a new topic or replacement diagram." },
};
function visual(name: string, description: string, properties: Record<string, Schema>, required: string[]) {
  return { name, description, parameters: { type: Type.OBJECT, properties, required } };
}

// Shared by ephemeral session constraints and the browser connection.
export const TUTOR_TOOLS: Tool[] = [{ functionDeclarations: [
  { name: "resume_video", description: "Close the chat after the learner understands or asks to continue." },
  visual("show_math", "Write one equation immediately before explaining it.", {
    ...common, sketch, more: { type: Type.BOOLEAN, description: "True if further working is needed to answer this question. False for the last line." }, latex: string("One short KaTeX expression without dollar delimiters."), highlight,
  }, ["latex", "more"]),
  visual("show_example", "Start a clean board for a new example or analogy, including a different example of the same concept. Call before speaking.", {
    setup: string("New scenario and givens, up to 140 characters. Use digits for quantities."),
    outcomes: { type: Type.ARRAY, description: "One to three short consequences, comparisons or worked steps in spoken order.", items: string("One condition and result, up to 120 characters.") },
    caption: common.caption, sketch,
  }, ["setup", "outcomes"]),
  visual("show_note", "Write a short key idea, rule or definition.", {
    ...common, sketch, note: string("Plain text, up to 180 characters."),
  }, ["note"]),
  visual("show_graph", "Plot a line through ordered samples. Include turning points. Use illustrative values only if clearly labelled.", {
    ...common, xLabel: string("Horizontal axis and units, max 24 characters"), yLabel: string("Vertical axis and units, max 24 characters"),
    points: { type: Type.ARRAY, description: "2 to 80 points with strictly increasing x", items: { type: Type.OBJECT, properties: { x: number, y: number }, required: ["x","y"] } },
    threshold: { type: Type.NUMBER, description: "Optional horizontal reference value" }, focus,
  }, ["xLabel", "yLabel", "points"]),
  visual("show_flow", "Draw a sequence. For a decision end with a question and give both outcomes.", {
    ...common, steps: { type: Type.ARRAY, description: "1 to 7 short boxes in order", items: string("Box label") },
    yes: string("Yes outcome"), no: string("No outcome"), focus,
  }, ["steps"]),
  visual("focus_step", "Point back to a visible drawing using its returned step number and annotate it.", {
    step: { type: Type.INTEGER }, caption: common.caption, focus, highlight,
  }, ["step", "caption"]),
] }];

export const TUTOR_IDLE_MS = 20_000;
