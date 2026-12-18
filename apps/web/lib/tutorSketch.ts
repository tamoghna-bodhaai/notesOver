// Live calls and persisted boards share this small drawing language. No model
// markup, URLs, CSS or raw path strings reach the renderer.
const colors = new Map([
  ["white", "#faf9f3"], ["yellow", "var(--yellow)"], ["blue", "var(--leaf)"],
  ["mint", "var(--mint)"], ["red", "var(--coral)"],
  // Near names the model reaches for; dropping a whole diagram over a colour word helps nobody.
  ["cyan", "var(--leaf)"], ["green", "var(--mint)"], ["teal", "var(--mint)"], ["orange", "var(--yellow)"],
  ["gold", "var(--yellow)"], ["pink", "var(--coral)"], ["coral", "var(--coral)"], ["gray", "#faf9f3"], ["grey", "#faf9f3"],
]);

export function parseStroke(command: string) {
  if (command.length > 140) return;
  const tokens = command.trim().split(/\s+/);
  const color = colors.get(tokens[0]?.toLowerCase());
  if (color) tokens.shift();
  const kind = tokens.shift()?.toLowerCase();
  const label = kind === "label" ? tokens.splice(2).join(" ") : "";
  if (tokens.some(s => !/^\d+(?:\.\d+)?$/.test(s))) return;
  const coords = tokens.map(Number);
  if (coords.some((v,i) => v > (i % 2 ? 120 : 160))) return;
  const [x,y,a,b] = coords;
  const n = coords.length;
  switch (kind) {
    case "dash": if (n !== 4) return; break;
    case "line": if (n < 4 || n > 24 || n % 2) return; break;
    case "curve": if (n !== 6) return; break;
    case "arrow": if (n !== 4 || (x === a && y === b)) return; break;
    case "box": if (n !== 4 || !a || !b || x+a > 160 || y+b > 120) return; break;
    case "circle":
    case "ellipse": {
      const ry = kind === "circle" ? a : b;
      if (n !== (kind === "circle" ? 3 : 4) || !a || !ry ||
          x-a < 0 || y-ry < 0 || x+a > 160 || y+ry > 120) return;
      break;
    }
    case "label": if (n !== 2 || !label || label.length > 20 || /[<>]/.test(label)) return; break;
    default: return;
  }
  return { kind, coords, label, color: color ?? "#faf9f3" };
}

// Other names the model uses for the same stroke.
const kinds = new Map([["text", "label"], ["rect", "box"], ["rectangle", "box"], ["dashed", "dash"], ["polyline", "line"], ["vector", "arrow"], ["segment", "line"]]);

function tidy(command: string) {
  const tokens = command.trim().split(/\s+/);
  const color = colors.has(tokens[0]?.toLowerCase()) ? [tokens.shift()!] : [];
  let kind = tokens.shift()?.toLowerCase().replace(/:$/, "") ?? "";
  kind = kinds.get(kind) ?? kind;
  if (kind === "label") {
    const numbers = tokens.splice(0, 2).map(s => s.replace(/[(),]/g, ""));
    return [...color, kind, ...numbers, tokens.join(" ").replace(/^(["'])(.*)\1$/, "$2")].join(" ");
  }
  const numbers = tokens.join(" ").replace(/[(),]/g, " ").trim().split(/\s+/);
  // "line 1 2 3 4 blue" means the same as "blue line 1 2 3 4".
  if (!color.length && colors.has(numbers[numbers.length - 1]?.toLowerCase())) color.push(numbers.pop()!);
  if (kind === "dot" || kind === "point") {
    kind = "circle";
    if (numbers.length === 2) numbers.push("2");
  }
  return [...color, kind, ...numbers].join(" ");
}

/** Shrink and shift a sketch that runs off the canvas. One scale for every stroke, so angles and proportions survive. */
function fit(lines: string[]) {
  const strokes = lines.map(line => {
    const tokens = line.split(" "), start = colors.has(tokens[0].toLowerCase()) ? 2 : 1, kind = tokens[start - 1];
    const count = kind === "label" ? 2 : tokens.length - start;
    return { head: tokens.slice(0, start), kind, v: tokens.slice(start, start + count).map(Number), rest: tokens.slice(start + count) };
  });
  if (strokes.some(s => s.v.length < 2 || !s.v.every(Number.isFinite))) return lines;
  const xs: number[] = [], ys: number[] = [];
  for (const { kind, v } of strokes) {
    if (kind === "circle" || kind === "ellipse") { const ry = kind === "circle" ? v[2] : v[3]; xs.push(v[0] - v[2], v[0] + v[2]); ys.push(v[1] - ry, v[1] + ry); }
    else if (kind === "box") { xs.push(v[0], v[0] + v[2]); ys.push(v[1], v[1] + v[3]); }
    else v.forEach((value, i) => (i % 2 ? ys : xs).push(value));
  }
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (![x0, x1, y0, y1].every(Number.isFinite) || x0 >= 0 && y0 >= 0 && x1 <= 160 && y1 <= 120) return lines;
  const k = Math.min(1, 144 / (x1 - x0), 104 / (y1 - y0));
  const dx = 80 - k * (x0 + x1) / 2, dy = 60 - k * (y0 + y1) / 2;
  return strokes.map(({ head, kind, v, rest }) => [...head, ...v.map((value, i) => {
    const size = i > 1 && (kind === "circle" || kind === "ellipse" || kind === "box");
    return Math.round((value * k + (size ? 0 : i % 2 ? dy : dx)) * 10) / 10;
  }), ...rest].join(" "));
}

/**
 * Accept harmless spelling differences instead of losing the picture over them. Anything whose meaning is unclear is
 * left as it is for sketchProblem to report. resize is off for later frames, which must line up with the first.
 */
export function repairSketch(sketch: unknown, resize = true): unknown {
  if (!Array.isArray(sketch) || !sketch.every(s => typeof s === "string")) return sketch;
  const lines = sketch.map(tidy);
  return resize ? fit(lines) : lines;
}

/** Why a sketch can't be drawn, worded so the tutor can correct it. Undefined when it is fine. */
export function sketchProblem(sketch: unknown): string | undefined {
  if (!Array.isArray(sketch) || !sketch.length || sketch.length > 20) return "sketch needs 1 to 20 commands.";
  const bad = sketch.findIndex((s) => typeof s !== "string" || !parseStroke(s));
  if (bad >= 0) return `sketch command ${bad + 1} is invalid: "${String(sketch[bad]).slice(0, 80)}". Commands: line, dash, arrow, circle, ellipse, box, curve, label (max 20 characters). Colours: white, blue, yellow, mint, red. Coordinates must be plain numbers inside 160 by 120, including the edges of circles and boxes.`;
  if (sketch.every((s) => parseStroke(s)?.label)) return "sketch needs at least one shape, not only labels.";
}
