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

/** Why a sketch can't be drawn, worded so the tutor can correct it. Undefined when it is fine. */
export function sketchProblem(sketch: unknown): string | undefined {
  if (!Array.isArray(sketch) || !sketch.length || sketch.length > 20) return "sketch needs 1 to 20 commands.";
  const bad = sketch.findIndex((s) => typeof s !== "string" || !parseStroke(s));
  if (bad >= 0) return `sketch command ${bad + 1} is invalid: "${String(sketch[bad]).slice(0, 80)}". Colours: white, blue, yellow, mint, red. Coordinates must be plain numbers inside 160 by 120, including the edges of circles and boxes.`;
  if (sketch.every((s) => parseStroke(s)?.label)) return "sketch needs at least one shape, not only labels.";
}
