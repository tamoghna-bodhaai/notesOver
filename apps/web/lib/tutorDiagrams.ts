/**
 * Diagrams whose geometry must be right. The tutor picks a type and its values; positions, angles and
 * directions are computed here, then drawn through the same sketch strokes as everything else.
 * Stages are cumulative and keep stroke order, so moving to the next stage or value animates in place.
 */
export const DIAGRAM_TYPES = ["refraction", "apparent_depth", "bent_pencil", "reflection", "incline", "pendulum", "projectile", "right_triangle", "convex_lens", "journey"] as const;
export type DiagramType = (typeof DIAGRAM_TYPES)[number];
export const MEDIA = { air: 1, water: 4 / 3, glass: 1.5, diamond: 2.42 } as const;
type Medium = keyof typeof MEDIA;

const rad = (deg: number) => deg * Math.PI / 180;
/** Strokes allow plain decimals inside the 160 × 120 canvas. */
const n = (v: number) => String(Math.round(v * 10) / 10);
const at = (...v: number[]) => v.map(n).join(" ");
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

class DiagramError extends Error {}

type Args = Record<string, unknown>;
function num(a: Args, key: string, fallback: number, lo: number, hi: number) {
  const v = a[key] ?? fallback;
  if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) throw new DiagramError(`${key} must be between ${lo} and ${hi} for ${a.type}.`);
  return v;
}
function medium(a: Args, key: string, fallback: Medium): Medium {
  const v = String(a[key] ?? fallback).toLowerCase();
  if (!Object.hasOwn(MEDIA, v)) throw new DiagramError(`${key} must be one of ${Object.keys(MEDIA).join(", ")}.`);
  return v as Medium;
}
function word(a: Args, key: string, fallback: string, max: number) {
  const v = typeof a[key] === "string" ? (a[key] as string).trim() : "";
  return v && v.length <= max && !/[<>]/.test(v) ? v : fallback;
}

const draw: Record<DiagramType, (a: Args) => string[][]> = {
  // The denser medium is always below. Light starts bottom left or top left and crosses at the centre.
  refraction(a) {
    const from = medium(a, "from", "water"), to = medium(a, "to", "air");
    if (from === to) throw new DiagramError("from and to must be different media.");
    const i = rad(num(a, "angle", 35, 10, 60)), L = 46;
    const up = MEDIA[from] > MEDIA[to], down = up ? 1 : -1; // which side the source is on
    const s = MEDIA[from] / MEDIA[to] * Math.sin(i);
    const total = s >= 1; // total internal reflection: the ray stays in its medium
    const r = total ? i : Math.asin(s);
    const endY = 60 - (total ? -1 : 1) * down * L * Math.cos(r);
    return [
      ["blue line 5 60 155 60", "dash 80 12 80 108", `yellow arrow ${at(80 - L * Math.sin(i), 60 + down * L * Math.cos(i), 80, 60)}`,
        `label 24 8 ${title(up ? to : from)}`, `label 24 112 ${title(up ? from : to)}`, `label 108 ${total === up ? 14 : 106} Normal`],
      [`yellow arrow ${at(80, 60, 80 + L * Math.sin(r), endY)}`],
      [`dash ${at(80, 60, 80 + L * Math.sin(i), 60 - down * L * Math.cos(i))}`],
    ];
  },
  // Seen from air. The image sits where the refracted ray, traced straight back, meets the vertical above the object.
  apparent_depth(a) {
    const inside = medium(a, "from", "water");
    if (inside === "air") throw new DiagramError("from must be the medium the object is in, not air.");
    const object = word(a, "object", "Coin", 7);
    const i = rad(25), r = Math.asin(Math.min(0.95, MEDIA[inside] * Math.sin(i)));
    const surface = 50, bottom = 105, exit = 95, x = exit - (bottom - surface) * Math.tan(i);
    const image = surface + (exit - x) / Math.tan(r), eye = Math.min(150, exit + 38 * Math.tan(r)), eyeY = surface - (eye - exit) / Math.tan(r);
    return [
      [`blue line 5 ${surface} 155 ${surface}`, `yellow circle ${at(x, bottom)} 5`, `yellow label ${at(x - 8 - object.length * 4, bottom)} ${object}`, `label 132 108 ${title(inside)}`],
      [`line ${at(x, bottom, exit, surface)}`, `arrow ${at(exit, surface, eye, eyeY)}`, `label ${at(eye > 125 ? eye - 24 : eye + 19, Math.max(9, eyeY))} Eye`],
      [`dash ${at(exit, surface, x, image)}`, `mint circle ${at(x, image)} 5`, `mint label ${at(x - 30, image)} Image`],
    ];
  },
  // The submerged part looks shallower (depth ÷ n), so the bend is always at the surface.
  bent_pencil(a) {
    const inside = medium(a, "from", "water");
    if (inside === "air") throw new DiagramError("from must be the liquid or solid the pencil stands in.");
    const surface = 60, tip = 106, x = 36 + 48 * (surface - 16) / (tip - 16), seen = surface + (tip - surface) / MEDIA[inside];
    return [
      ["box 20 30 80 82", `blue line 20 ${surface} 100 ${surface}`, `yellow line ${at(36, 16, x, surface)}`, `dash ${at(x, surface, 84, tip)}`, `label 128 62 ${title(inside)}`, "label 130 109 Actual"],
      [`yellow line ${at(x, surface, 84, seen)}`, "yellow label 126 88 Seen"],
    ];
  },
  reflection(a) {
    const i = rad(num(a, "angle", 40, 20, 60)), L = 70, x = L * Math.sin(i), y = 95 - L * Math.cos(i);
    const mx = 34 * Math.sin(i / 2), my = 95 - 34 * Math.cos(i / 2);
    return [
      ["blue line 10 95 150 95", "dash 80 95 80 20", "label 80 10 Normal", "label 80 108 Mirror", `yellow arrow ${at(80 - x, y, 80, 95)}`, `label ${at(80 - mx, my)} i`],
      [`mint arrow ${at(80, 95, 80 + x, y)}`, `label ${at(80 + mx, my)} r`],
    ];
  },
  // Weight straight down, normal force perpendicular to the slope, friction up the slope.
  incline(a) {
    const t = rad(num(a, "angle", 30, 20, 45)), base = Math.min(130, 80 / Math.tan(t)), h = base * Math.tan(t);
    const u = [Math.cos(t), -Math.sin(t)], out = [-Math.sin(t), -Math.cos(t)], m = [15 + base / 2, 105 - h / 2];
    const p = (along: number, off: number) => [m[0] + along * u[0] + off * out[0], m[1] + along * u[1] + off * out[1]];
    const c = p(0, 8), N = p(0, 40), f = p(32, 8);
    return [
      [`line ${at(15, 105, 15 + base, 105, 15 + base, 105 - h, 15, 105)}`, `line ${at(...p(-8, 0), ...p(-8, 16), ...p(8, 16), ...p(8, 0))}`, `label ${at(a.angle !== undefined && num(a, "angle", 30, 20, 45) > 35 ? 36 : 46, 98)} θ`],
      [`yellow arrow ${at(c[0], c[1], c[0], Math.min(116, c[1] + 34))}`, `yellow label ${at(c[0] + 14, Math.min(112, c[1] + 30))} mg`,
        `mint arrow ${at(...p(0, 16), ...N)}`, `mint label ${at(N[0] + 10, N[1])} N`, ...(a.friction === false ? [] : [`red arrow ${at(...p(8, 8), ...f)}`, `red label ${at(f[0] + 4, f[1] - 10)} f`])],
    ];
  },
  pendulum(a) {
    const t = rad(num(a, "angle", 30, 15, 45)), x = 80 + 72 * Math.sin(t), y = 12 + 72 * Math.cos(t);
    return [
      ["line 50 12 110 12", "dash 80 12 80 100", `line ${at(80, 12, x, y)}`, `blue circle ${at(x, y)} 6`, `label ${at(80 + 44 * Math.sin(t / 2), 12 + 44 * Math.cos(t / 2))} θ`],
      [`yellow arrow ${at(x, y, x, Math.min(118, y + 30))}`, `yellow label ${at(Math.min(146, x + 14), Math.min(112, y + 26))} mg`,
        `mint arrow ${at(x, y, x - 30 * Math.sin(t), y - 30 * Math.cos(t))}`, `mint label ${at(x - 24 * Math.sin(t) + 13, y - 24 * Math.cos(t))} T`],
    ];
  },
  // A quadratic curve is an exact parabola when its control point is twice the peak height.
  projectile(a) {
    const t = rad(num(a, "angle", 45, 30, 70)), R = Math.min(120, 180 / Math.tan(t)), H = R * Math.tan(t) / 4, top = 100 - H, mid = 20 + R / 2;
    const tip = [20 + 30 * Math.cos(t), 100 - 30 * Math.sin(t)];
    return [
      ["blue line 5 100 155 100", `curve ${at(20, 100, mid, 100 - 2 * H, 20 + R, 100)}`, `yellow arrow ${at(20, 100, ...tip)}`, `yellow label ${at(Math.max(6, tip[0] - 14), tip[1] - 4)} v`],
      [`mint arrow ${at(mid, top, mid + 28, top)}`, `mint label ${at(mid + 40, top - 4)} vx`,
        `red arrow ${at(mid, top, mid, Math.min(98, top + 24))}`, `red label ${at(mid - 10, Math.min(92, top + 18))} g`],
    ];
  },
  // Legs to scale, hypotenuse computed.
  right_triangle(a) {
    const b = num(a, "base", 4, 0.01, 1e6), h = num(a, "height", 3, 0.01, 1e6), unit = word(a, "unit", "", 3);
    const k = Math.min(100 / b, 80 / h), w = b * k, t = h * k;
    if (w < 12 || t < 12) throw new DiagramError("The sides are too unequal to draw to scale. Use show_math.");
    const side = (v: number) => `${Number(v.toPrecision(3))}${unit ? " " + unit : ""}`;
    return [
      [`line ${at(34, 98, 34 + w, 98, 34, 98 - t, 34, 98)}`, "line 34 91 41 91 41 98", `label ${at(34 + w / 2, 111)} ${side(b)}`, `label ${at(16, 98 - t / 2)} ${side(h)}`],
      [`yellow label ${at(34 + w / 2 + 12 + side(Math.hypot(b, h)).length * 4, 98 - t / 2 - 8)} ${side(Math.hypot(b, h))}`],
    ];
  },
  // Object distance in focal lengths. Beyond F the image is real and inverted, inside F virtual and upright.
  convex_lens(a) {
    const u = num(a, "objectDistance", 2, 0.3, 3.5);
    if (u > 0.7 && u < 1.3) throw new DiagramError("objectDistance between 0.7 and 1.3 focal lengths puts the image too far away to draw. Choose another value.");
    const real = u > 1, v = u / Math.abs(u - 1), m = v / u, axis = 55;
    const f = Math.min(30, 70 / u, 70 / v), h = Math.min(22, 48 / m), xo = 80 - u * f, xi = real ? 80 + v * f : 80 - v * f, yi = real ? axis + h * m : axis - h * m;
    const run = (slope: number, y0: number) => { const t = Math.min(70, (112 - y0) / slope); return [80 + t, y0 + slope * t]; };
    const one = real ? [xi, yi] : run(h / f, axis - h), two = real ? [xi, yi] : run(h / (u * f), axis);
    return [
      [`line 4 ${axis} 156 ${axis}`, `blue ellipse 80 ${axis} 6 48`, `yellow arrow ${at(xo, axis, xo, axis - h)}`, `yellow label ${at(xo, axis + 11)} O`, `circle ${at(80 + f, axis)} 1.5`, `label ${at(80 + f, axis + (real ? -10 : 11))} F`],
      [`line ${at(xo, axis - h, 80, axis - h, ...one)}`, `line ${at(xo, axis - h, ...two)}`],
      [...(real ? [] : [`dash ${at(80, axis - h, xi, yi)}`, `dash ${at(xo, axis - h, xi, yi)}`]), `mint arrow ${at(xi, axis, xi, yi)}`, `mint label ${at(xi, axis + (real ? -10 : 11))} I`],
    ];
  },
  // Motion along a straight line, to scale: one arrow per leg, then the displacement from start to finish.
  journey(a) {
    const p = a.positions ?? [0, 10, 0], unit = word(a, "unit", "m", 3);
    if (!Array.isArray(p) || p.length < 2 || p.length > 4 || !p.every(v => typeof v === "number" && Math.abs(v) <= 1e6) || p.some((v, i) => i && v === p[i - 1]))
      throw new DiagramError("positions must be 2 to 4 numbers, each different from the one before, e.g. [0, 10, 0].");
    const lo = Math.min(...p), hi = Math.max(...p), x = (v: number) => 24 + 112 * (v - lo) / (hi - lo);
    const stops = [...new Set<number>(p)], sorted = [...stops].sort((m, k) => m - k);
    if (sorted.some((v, i) => i && x(v) - x(sorted[i - 1]) < 24)) throw new DiagramError("Two positions are too close together to draw to scale. Choose others.");
    const places = Array.isArray(a.places) ? a.places : [];
    const name = (v: number) => word({ place: places[p.indexOf(v)] }, "place", "ABCD"[stops.indexOf(v)], 8);
    const size = (v: number) => `${Number(Math.abs(v).toPrecision(3))} ${unit}`;
    const leg = (i: number) => {
      const y = 54 - 17 * i, color = ["yellow", "blue", "red"][i];
      return [`${color} arrow ${at(x(p[i]), y, x(p[i + 1]), y)}`, `${color} label ${at((x(p[i]) + x(p[i + 1])) / 2, y - 9)} ${size(p[i + 1] - p[i])}`];
    };
    const end = p[p.length - 1], net = end - p[0], label = `mint label 80 112 Net ${size(net)}`;
    return [
      ["line 12 66 148 66", ...stops.flatMap(v => [`circle ${at(x(v), 66)} 2`, `label ${at(x(v), 78)} ${name(v)}`]), ...leg(0)],
      ...p.slice(2, -1).map((_, i) => leg(i + 1)),
      // The net displacement comes with the final leg, so the tutor can't finish without it.
      [...(p.length > 2 ? leg(p.length - 2) : []), net ? `mint arrow ${at(x(p[0]), 96, x(end), 96)}` : `mint circle ${at(x(end), 66)} 5`, label],
    ];
  },
};

/** Strokes for a requested diagram, or a message the tutor can act on. */
export function diagramStrokes(input: unknown): { strokes: string[]; stage: number; stages: number } | { error: string } {
  const a = (input && typeof input === "object" ? input : {}) as Args;
  if (!DIAGRAM_TYPES.includes(a.type as DiagramType)) return { error: `diagram.type must be one of ${DIAGRAM_TYPES.join(", ")}.` };
  try {
    const stages = draw[a.type as DiagramType](a);
    const stage = typeof a.stage === "number" ? Math.min(stages.length, Math.max(1, Math.round(a.stage))) : stages.length;
    return { strokes: stages.slice(0, stage).flat(), stage, stages: stages.length };
  } catch (e) {
    if (e instanceof DiagramError) return { error: e.message };
    throw e;
  }
}

/** Ray optics drawn freehand came out with rays bending the wrong way, so it only goes through the templates. */
export const needsTemplate = (text: string) =>
  /refract|snell|apparent(?:ly)? (?:depth|position|coin)|(?:light|ray|pencil|kiran)\b.{0,60}\b(?:bend|bent|mud)|अपवर्तन|প্রতিসরণ|વક્રીભવન/i.test(text);
