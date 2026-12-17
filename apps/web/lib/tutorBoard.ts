import katex from "katex";
import { z } from "zod";

const label = z.string().trim().min(1).max(80);
const common = { caption: label.optional(), fresh: z.boolean().optional() };
const value = z.number().min(-1e12).max(1e12);
const axis = z.string().trim().min(1).max(24);
const point = z.object({ x: value, y: value });
const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("show_math"), ...common, latex: z.string().trim().min(1).max(600).regex(/^[^$]+$/), highlight: label.optional() }),
  z.object({ kind: z.literal("show_note"), ...common, note: z.string().trim().min(1).max(180) }),
  z.object({ kind: z.literal("show_graph"), ...common, xLabel: axis, yLabel: axis, points: z.array(point).min(2).max(80), threshold: value.optional(), focus: z.int().positive().optional() }),
  z.object({ kind: z.literal("show_flow"), ...common, steps: z.array(label).min(1).max(7), yes: label.optional(), no: label.optional(), focus: z.int().positive().optional() }),
  z.object({ kind: z.literal("focus_step"), step: z.int().positive(), caption: label, highlight: label.optional(), focus: z.int().positive().optional() }),
]);
export type BoardStep = z.infer<typeof schema>;
export type Drawing = Exclude<BoardStep, { kind: "focus_step" }>;
export type BoardRow = { step: number; drawing: Drawing };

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
  return true;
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

export function rowsAt(steps: BoardStep[], count = steps.length) {
  let rows: BoardRow[] = [];
  let active = 0;
  for (let i = 0; i < count; i++) {
    const d = steps[i];
    if (d.kind === "focus_step") {
      const row = rows.find(r => r.step === d.step);
      if (!row) continue;
      const updated = { ...row.drawing, caption: d.caption, highlight: d.highlight, focus: d.focus };
      if (!validFocus(updated)) continue;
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
