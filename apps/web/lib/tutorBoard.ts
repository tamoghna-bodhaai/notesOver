import { parseStroke } from "./tutorSketch";
import katex from "katex";
import { z } from "zod";

// Lose the optional sketch as a whole if any stroke is invalid. Partial
// diagrams (e.g. a missing force vector) could teach the wrong relationship.
const sketchLines = z.array(z.string().max(140)).min(1).max(20)
  .refine(lines => lines.length <= 20 && lines.every(parseStroke) && lines.some(line => !parseStroke(line)?.label));
const sketch = sketchLines.optional().catch(undefined);
const label = z.string().trim().min(1).max(120);
const common = { caption: label.optional(), fresh: z.boolean().optional() };
const value = z.number().min(-1e12).max(1e12);
const axis = z.string().trim().min(1).max(24);
const point = z.object({ x: value, y: value });
const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("show_math"), sketch, ...common, latex: z.string().trim().min(1).max(600).regex(/^[^$]+$/), highlight: label.optional() }),
  z.object({ kind: z.literal("show_example"), sketch, caption: label.optional(), fresh: z.literal(true).default(true),
    setup: z.string().trim().min(1).max(140), outcomes: z.array(z.string().trim().min(1).max(120)).min(1).max(3) }),
  z.object({ kind: z.literal("show_note"), sketch, ...common, note: z.string().trim().min(1).max(180) }),
  z.object({ kind: z.literal("show_graph"), ...common, xLabel: axis, yLabel: axis, points: z.array(point).min(2).max(80), threshold: value.optional(), focus: z.int().positive().optional() }),
  z.object({ kind: z.literal("show_flow"), ...common, steps: z.array(label).min(1).max(7), yes: label.optional(), no: label.optional(), focus: z.int().positive().optional() }),
  z.object({ kind: z.literal("focus_step"), sketch: sketchLines.optional(), motion: z.enum(["accelerate","decelerate","linear"]).optional(), compare: z.boolean().optional(),
    values: z.array(value).min(2).max(80).optional(), note: z.string().trim().min(1).max(180).optional(), step: z.int().positive(), caption: label, highlight: label.optional(), focus: z.int().positive().optional() }),
]);
export type BoardStep = z.infer<typeof schema>;
export type Drawing = Exclude<BoardStep, { kind: "focus_step" }> & { focus?: number };
export type BoardRow = { step: number; drawing: Drawing; previous?: Drawing; motion?: Extract<BoardStep, {kind:"focus_step"}>["motion"]; compare?: boolean; changedAt?: number };

export function formula(latex: string, highlight?: string) {
  const render = (s: string) => katex.renderToString(s, { displayMode: true, trust: false, maxSize: 10, maxExpand: 300, throwOnError: true });
  if (highlight) {
    // A learner asking about "a" in a fraction must not colour the a in \frac.
    const commands = [...latex.matchAll(/\\(?:[a-zA-Z]+|.)/g)];
    for (let at = latex.indexOf(highlight); at >= 0; at = latex.indexOf(highlight, at+1)) {
      const end = at + highlight.length;
      const cutsCommand = commands.some(match => {
        const start = match.index, stop = start + match[0].length;
        return (start < at && at < stop) || (start < end && end < stop);
      });
      if (cutsCommand || /[{}]/.test(highlight) && !/^[^{}]*(?:\{[^{}]*\}[^{}]*)+$/.test(highlight)) continue;
      try {
        return render(latex.slice(0,at) + `{\\textcolor{#FFFF00}{${highlight}}}` + latex.slice(end));
      } catch { /* Keep the original expression if this term can't stand alone. */ }
    }
  }
  return render(latex);
}

function validFocus(d: Drawing) {
  if (d.kind === "show_flow") return !!d.yes === !!d.no && (!d.focus || d.focus <= d.steps.length + (d.yes ? 2 : 0));
  if (d.kind === "show_graph") return (!d.focus || d.focus <= d.points.length) && d.points.every((p,i,a) => !i || p.x > a[i-1].x);
  return !d.focus || (!!d.sketch && d.focus <= d.sketch.length);
}

// The same boundary handles model output and untrusted saved chats.
export function readStep(input: unknown): BoardStep | undefined {
  const result = schema.safeParse(input);
  if (!result.success) return;
  const d = result.data;
  if (d.kind === "show_math") {
    try { formula(d.latex); } catch { return; }
  }
  if (d.kind === "focus_step" || validFocus(d)) return d;
}

/** Why readStep refused a step, naming the field so the tutor can correct it. */
export function stepProblem(input: unknown) {
  const issue = schema.safeParse(input).error?.issues[0];
  return issue ? `${issue.path.join(".") || "drawing"}: ${issue.message}.` : "Check the KaTeX, increasing x values, paired yes/no branches and that focus exists.";
}

export function rowsAt(steps: BoardStep[], count = steps.length) {
  let rows: BoardRow[] = [];
  let active = 0;
  for (let i = 0; i < count; i++) {
    const d = steps[i];
    if (d.kind === "focus_step") {
      const row = rows.find(r => r.step === d.step);
      if (!row) continue;
      const old = row.drawing;
      if (d.note && old.kind !== "show_note") continue;
      if (d.sketch && (old.kind === "show_graph" || old.kind === "show_flow")) continue;
      if (d.values && (old.kind !== "show_graph" || d.values.length !== old.points.length)) continue;
      const updated = { ...old, caption: d.caption, highlight: d.highlight, focus: d.focus };
      if (d.sketch && updated.kind !== "show_graph" && updated.kind !== "show_flow") updated.sketch = d.sketch;
      if (d.note && updated.kind === "show_note") updated.note = d.note;
      const values = d.values;
      if (values && updated.kind === "show_graph") updated.points = updated.points.map(({x}, j) => ({x,y:values[j]}));
      if (!validFocus(updated)) continue;
      row.previous = old;
      row.changedAt = i+1;
      row.compare = d.compare;
      row.motion = d.motion;
      row.drawing = updated;
      active = row.step;
    } else {
      if (d.fresh) rows = [];
      rows.push({ step: i + 1, drawing: d });
      active = i + 1;
    }
  }
  return { rows, active };
}

// Voice transcriptions can split a question across packets. Match the assembled
// question, and also recognise examples the tutor volunteers without a request.
export function asksForExample(question: string) {
  if (/^Explain board step |\b(?:this|that|the same|previous|last) example\b/i.test(question) && !/\b(?:another|different|new)\b/i.test(question)) return false;
  return /\b(?:examples?|analog(?:y|ies)|illustration|different scenario|another case|misal|misaal|udaharan)\b|उदाहरण|मिसाल|উদাহরণ|উদাহরন|ઉદાહરણ|दाखला/i.test(question);
}

type ReplyLine = { who: "you" | "tutor"; text: string; board?: BoardStep };

// Use only speech already released by the audio worklet. This temporary page
// never changes tool step numbers or duplicates the transcript in saved chats.
export function liveBoard(steps: BoardStep[], lines: ReplyLine[]): BoardStep[] {
  let i = lines.length - 1;
  while (i >= 0 && lines[i].who === "you") i--;
  const reply = lines[i];
  if (!reply?.text || reply.board || lines[i-1]?.who !== "you") return steps;
  if (!asksForExample(lines[i-1].text) &&
      !/\b(?:imagine|suppose|think of|for example|for instance|consider a|maan lo|socho)\b|मान लो|सोचिए|ধরো/i.test(reply.text)) return steps;
  const content = reply.text.split(/\b(?:does that make sense|shall we continue|does that help|is that clear)\b/i)[0].trim();
  if (!content) return steps;
  const result = [...steps];
  let rest = content;
  while (rest) {
    let end = Math.min(180, rest.length);
    if (rest.length > end) {
      const boundary = rest.lastIndexOf(" ", end);
      if (boundary > 0) end = boundary;
    }
    result.push({ kind: "show_note", fresh: result.length === steps.length, note: rest.slice(0,end) });
    rest = rest.slice(end).trimStart();
  }
  return result;
}
