"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { SparkMark } from "@/components/Logo";

/**
 * The public landing page ("Version 2, for everyone" on the xplAIn website redesign canvas).
 * One rAF loop drives the canvas particle field, the pinned "how it works" scenes, the ribbons,
 * auto-advancing panels and the refraction board. Everything stops and settles under reduced motion.
 */

export type LandingTopic = { name: string; meta: string };
type Vec = [number, number];
type V3 = [number, number, number];

const STARTERS = ["Electricity", "Thermodynamics", "Heredity", "JEE Main", "Probability", "NEET UG"];
const RIB_A = ["Laws of Motion", "Trigonometric Functions", "Photosynthesis", "Chemical Kinetics", "Current Electricity", "Integrals", "Heredity", "Gravitation"];
const RIB_B = ["JEE Main", "NEET UG", "CUET UG", "IOQM", "WBJEE", "CLAT UG", "SSC CGL", "NATA", "CA Foundation", "UPSC NDA & NA"];
const ASKS: [string, RegExp][] = [
  ["How does DNA hold so much?", /dna|gene|hered|cell|bio|protein/i],
  ["Why do planets move in ellipses?", /planet|orbit|gravit|moon|sun|kepler|space/i],
  ["How does a ripple travel?", /wave|ripple|sound|light|water|oscill/i],
  ["What does an integral measure?", /integr|area|calcul|deriv|graph|function|sum/i],
  ["What shape is an electron’s orbital?", /atom|electron|orbital|chem|bond|molec/i],
];
const STEPS: [string, string][] = [
  ["Start with a question", "Type it, take a photo of it, or pick a chapter."],
  ["It finds its voice", "Choose from twelve narrators in six languages."],
  ["Every step gets drawn", "Graphs, equations and diagrams appear as they’re explained."],
  ["Then press play", "Pause, rewind, ask about it or send it to a friend."],
];
const SAYS: [code: string, label: string, word: string][] = [
  ["hi-Latn", "Hinglish", "Samajh aaya?"], ["hi", "हिन्दी", "समझ आया?"], ["bn", "বাংলা", "বুঝেছ?"],
  ["gu", "ગુજરાતી", "સમજાયું?"], ["mr", "मराठी", "समजलं?"], ["en-IN", "English", "Got it?"],
];
const DOUBT: Record<string, [string, string]> = {
  "hi-Latn": ["C se A tak work zero kyun hai?", "C se A wali vertical line dekho. Pressure badal raha hai, par volume wahi hai. Volume change nahi, toh us path pe work zero."],
  hi: ["C से A तक किया गया कार्य शून्य क्यों है?", "C से A वाली खड़ी रेखा देखो। दाब बदलता है, पर आयतन वही रहता है। आयतन में कोई बदलाव नहीं, तो उस रास्ते पर कोई कार्य नहीं होता।"],
  bn: ["C থেকে A পর্যন্ত কাজ শূন্য কেন?", "C থেকে A-এর খাড়া রেখাটা দেখো। চাপ বদলায়, কিন্তু আয়তন একই থাকে। আয়তনের কোনো পরিবর্তন নেই, তাই ওই পথে কোনো কাজ হয় না।"],
  gu: ["C થી A સુધી કાર્ય શૂન્ય કેમ છે?", "C થી A વાળી ઊભી રેખા જુઓ. દબાણ બદલાય છે, પણ કદ એટલું જ રહે છે. કદ બદલાતું નથી, એટલે એ માર્ગ પર કોઈ કાર્ય થતું નથી."],
  mr: ["C पासून A पर्यंत कार्य शून्य का?", "C ते A ही उभी रेषा बघा. दाब बदलतो, पण आकारमान तेच राहते. आकारमानात बदल नाही, म्हणून त्या मार्गावर कार्य होत नाही."],
  "en-IN": ["Why is the work from C to A zero?", "See the vertical line from C to A? Pressure changes, but volume stays the same. No change in volume means no work along that path."],
};
const SCENES: [number, number, string][] = [[0, 12.8, "Two questions"], [12.8, 25.2, "Loop means work"], [25.2, 43.5, "Add the pieces"], [43.5, 58.5, "Heat on A to B"], [58.5, 67.5, "The answer"]];
const FAQS: [string, string][] = [
  ["Who is it for?", "Anyone studying Classes 8 to 12 or preparing for an entrance exam, and anyone teaching or helping them. You can start on your own, without a school or a teacher."],
  ["Which syllabus does it follow?", "CBSE, ICSE / ISC and West Bengal, for Classes 8 to 12. Maths and science for CBSE and ICSE / ISC Classes 9 to 12 follow the published syllabus. Other topic lists are drafts and marked that way. Exam topic lists are study outlines, so check the official syllabus for your year."],
  ["How many videos can I make?", "Students get 20 videos every month. Follow-up questions don’t count, and a video that doesn’t finish is given back."],
  ["How long does one take?", "A few minutes. You can leave the page and you’ll be told when it’s ready. On your own syllabus topics, you can practise while you wait."],
  ["I teach. What else do I get?", "Whole-chapter lessons that can follow your own textbook, practice you review before publishing, worksheets with your school’s name, a present mode for the projector, and a link to share with the class."],
];
const LINES: [string, string][] = [
  ["hi-Latn", "Har bounce mein thodi energy kam ho jaati hai"], ["hi", "हर उछाल में थोड़ी ऊर्जा कम हो जाती है"], ["bn", "প্রতিটা লাফে একটু শক্তি কমে যায়"],
  ["gu", "દરેક ઉછાળે થોડી ઊર્જા ઓછી થાય છે"], ["mr", "प्रत्येक उसळीत थोडी ऊर्जा कमी होते"], ["en-IN", "Every bounce loses a little energy"],
];
const NAMES = ["Ananya", "Rohan", "Meera", "Arjun", "Riya", "Sourav", "Kavya", "Dhruv", "Gauri", "Omkar", "Priya", "Vikram"];
const CHAPTERS = ["Motion in a Plane", "Laws of Motion", "Work, Energy and Power", "Gravitation"];
const TYPED = "Why does it bounce lower each time?";
const VIDEO_LENGTH = 67.4;
const PLAY = "M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z", PAUSE = "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z", TAU = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const power3Out = (t: number) => 1 - Math.pow(1 - t, 4);
const power1In = (t: number) => t * t;

/** Where particle i of n sits in each hero shape (DNA, atom, ripple, integral, orbital), in a unit box. */
const SHAPE: ((i: number, n: number, r: number[]) => V3)[] = [
  (i, _n, r) => { const t = r[0] * 2 - 1, a = t * 7.2, k = i % 5; if (k === 4) { const tt = Math.round(t * 13) / 13, aa = tt * 7.2, m = r[1] * 2 - 1; return [Math.cos(aa) * .42 * m, tt * 1.2, Math.sin(aa) * .42 * m]; } const s = k % 2 ? Math.PI : 0, j = .035; return [Math.cos(a + s) * .42 + (r[1] - .5) * j, t * 1.2, Math.sin(a + s) * .42 + (r[2] - .5) * j]; },
  (i, _n, r) => { const ball = (cx: number, cy: number, cz: number, R: number): V3 => { const u = r[0] * TAU, v = Math.acos(2 * r[1] - 1); return [cx + R * Math.sin(v) * Math.cos(u), cy + R * Math.cos(v), cz + R * Math.sin(v) * Math.sin(u)]; }; const k = i % 20; if (k < 5) return ball(.3, 0, 0, .2); if (k < 7) return ball(-.62, 0, .33, .09); if (k < 8) return ball(.2, 0, -.86, .06); const o = k < 13 ? [.95, .62] : k < 17 ? [1.22, .9] : [.62, .42], a = r[0] * TAU, e = (r[1] - .5) * .02; return [Math.cos(a) * (o[0] + e) - (o[0] - .7) * .4, (r[2] - .5) * .012, Math.sin(a) * (o[1] + e)]; },
  (i, n) => { const q = Math.ceil(Math.sqrt(n)), gx = (i % q) / q * 2 - 1, gz = Math.floor(i / q) / q * 2 - 1; return [gx * 1.2, 0, gz * 1.2]; },
  (i, _n, r) => { const f = (x: number) => .52 * Math.sin(x * 2.3 + .5) + .18; if (i % 4 === 0) { const x = r[0] * 2.3 - 1.15; return [x, f(x), (r[1] - .5) * .03]; } const b = Math.floor(r[0] * 15), x0 = -1.15 + b * 2.3 / 15, w = 2.3 / 15 * .78, h = f(x0 + w / 2) + .7; if (i % 4 === 1) { const e = r[1]; return e < .5 ? [x0 + (i % 8 < 4 ? 0 : w), -.7 + h * e * 2, 0] : [x0 + w * (e - .5) * 2, -.7 + h, 0]; } return [x0 + w * r[1], -.7 + h * r[2], (r[3] - .5) * .22]; },
  (i, _n, r) => { if (i % 4 === 0) { const a = r[0] * TAU, b = r[1] * TAU; return [Math.cos(a) * (.5 + .09 * Math.cos(b)), .09 * Math.sin(b), Math.sin(a) * (.5 + .09 * Math.cos(b))]; } const c = 1 - Math.pow(r[0], 1.7), s = i % 2 ? 1 : -1, a = r[1] * TAU, R = 1.15 * c * (.86 + .14 * r[2]), q = Math.sqrt(Math.max(0, 1 - c * c)); return [R * q * Math.cos(a) * .95, s * R * c, R * q * Math.sin(a) * .95]; },
];

/* The "how it works" stage is 1440 by 810, or 390 by 470 on a phone. The line morphs between four paths. */
const HOPS: Vec[] = [[.421, 330], [.326, 198], [.253, 119]], HOP_AT = [0, .421, .747];
const hop = (u: number): Vec => { const k = u < .421 ? 0 : u < .747 ? 1 : 2; return [k, clamp((u - HOP_AT[k]) / HOPS[k][0], 0, 1)]; };
const LINE: ((u: number, t: number) => Vec)[] = [
  (u) => { if (u < .8) { const a = Math.PI + u / .8 * Math.PI * 1.5; return [745 + 140 * Math.cos(a), 235 + 140 * Math.sin(a)]; } return [745, 375 + (u - .8) / .2 * 95]; },
  (u, t) => [-300 + u * 2040, 345 + Math.sin(u * 84 + t * 3) * (24 + 112 * Math.pow(Math.sin(u * Math.PI), 2) * (.55 + .45 * Math.sin(u * 15 - t * 2.4)))],
  (u) => { const [k, p] = hop(u); return [130 + u * 1200, 470 - HOPS[k][1] * 4 * p * (1 - p)]; },
  (u) => { const P: Vec[] = [[965, 185], [1100, 265], [965, 345], [965, 185]], k = Math.min(2, Math.floor(u * 3)), f = u * 3 - k; return [mix(P[k][0], P[k + 1][0], f), mix(P[k][1], P[k + 1][1], f)]; },
];
const SMALL: ((q: Vec) => Vec)[] = [
  ([x, y]) => [(x - 745) * .5 + 305, (y - 95) * .5 + 74], ([x, y]) => [x * .271, (y - 345) * .42 + 200],
  ([x, y]) => [(x - 130) * .28 + 27, (y - 470) * .52 + 298], ([x, y]) => [(x - 690) * .542 + 16, (y - 96) * .542 + 196],
];
/** Stage background, text, sub-text, line and ball colours for scenes 2–4 (scene 1 is the mist default). */
const SCENE_COLORS = [
  { bg: "#c8eb8a", fg: "#18201a", sub: "#18201a", line: "#18201a", ball: "#f8faf5" },
  { bg: "#101612", fg: "#eff5eb", sub: "#b9c9b9", line: "#c8eb8a", ball: "#eff5eb" },
  { bg: "#2f6b2f", fg: "#ffffff", sub: "#eff5eb", line: "#c8eb8a", ball: "#c8eb8a" },
];
const SCENE_START = { bg: "#eef2ea", fg: "#18201a", sub: "#4a5a4c", line: "#2f6b2f", ball: "#c8eb8a" };

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** Scroll position p (0–4) to scene styling. Replaces a GSAP timeline: items rise in, then leave as the next scene arrives. */
function paintScenes(root: HTMLElement, p: number) {
  const T = (x: number) => x + .4, time = p + .4, seen = [0, 0, 0, 0];
  root.querySelectorAll<HTMLElement>("[data-it]").forEach((e) => {
    const s = Number(e.dataset.it), r = Number(e.dataset.rot), j = seen[s]++, dir = j % 2 ? 1 : -1;
    let y = 190, rot = r + dir * 9, sc = .86, a = 0;
    const inAt = T(s - .25 + j * .04), k = clamp((time - inAt) / .24, 0, 1), f = power3Out(k);
    if (time >= inAt) { y = mix(190, 0, f); rot = mix(r + dir * 9, r, f); sc = mix(.86, 1, f); a = f; }
    if (s < 3) { const outAt = T(s + .6 + j * .02); if (time >= outAt) { const g = power1In(clamp((time - outAt) / .16, 0, 1)); y = mix(y, -190, g); rot = mix(rot, r - dir * 7, g); sc = mix(sc, .94, g); a = mix(a, 0, g); } }
    e.style.transform = `translateY(${y.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
    e.style.opacity = a.toFixed(3);
    e.style.visibility = a > .001 ? "visible" : "hidden";
  });
  type Key = keyof typeof SCENE_START;
  const keys = Object.keys(SCENE_START) as Key[];
  const c = Object.fromEntries(keys.map((k) => [k, hex(SCENE_START[k])])) as Record<Key, number[]>;
  SCENE_COLORS.forEach((to, i) => {
    const at = T(i + .72); if (time < at) return; const g = clamp((time - at) / .22, 0, 1);
    for (const k of keys) { const b = hex(to[k]); c[k] = c[k].map((v, j) => mix(v, b[j], g)); }
  });
  const rgb = (k: Key) => "rgb(" + c[k].map(Math.round).join(",") + ")";
  const stk = root.querySelector<HTMLElement>("[data-stk]");
  if (stk) { stk.style.backgroundColor = rgb("bg"); stk.style.color = rgb("fg"); stk.style.setProperty("--sub", rgb("sub")); }
  root.querySelector("[data-line]")?.setAttribute("stroke", rgb("line"));
  root.querySelector("[data-ball]")?.setAttribute("fill", rgb("ball"));
  const plot = root.querySelector("[data-plot]");
  if (plot) { const o = time < T(1.94) ? 0 : time < T(2.1) ? (time - T(1.94)) / .16 : time < T(2.64) ? 1 : 1 - clamp((time - T(2.64)) / .12, 0, 1); plot.setAttribute("opacity", o.toFixed(3)); }
}

type Engine = {
  n: number; r: number[][]; pos: Float32Array; spd: Float32Array; goal: V3[]; cur: number;
  mouse: { x: number; y: number; px: number; py: number }; mx: number; my: number; rx?: number; rz: number; sx: number; sy: number;
  rib: number[]; vel: number; top?: number; next: { q: number; pan: number; say: number }; t0: number; last: number; raf: number;
  hold: boolean; saidPick: boolean; touched: boolean; dragging: boolean; ang: number; voice: number; plotted?: boolean; vis?: boolean; userPaused: boolean; still: boolean;
};

function Tile() {
  return (
    <span className="lp-tile" aria-hidden="true"><SparkMark size={20} /></span>
  );
}

function Bars({ count = 4, step = .15, style, on }: { count?: number; step?: number; style?: CSSProperties; on?: boolean }) {
  return (
    <span className="bars" aria-hidden="true" data-on={on === undefined ? undefined : String(on)} style={style}>
      {Array.from({ length: count }, (_, i) => <i key={i} style={i ? { animationDelay: `${(i * step).toFixed(2)}s` } : undefined} />)}
    </span>
  );
}

const Arrow = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

export function Landing({ topics, examCount }: { topics: LandingTopic[]; examCount: number }) {
  const [text, setText] = useState("");
  const [shape, setShape] = useState(0);
  const [sent, setSent] = useState(false);
  const [demo, setDemo] = useState(true);
  const [step, setStep] = useState(0);
  const [pinned, setPinned] = useState(true);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [lang, setLang] = useState<string | null>(null);
  const [pan, setPan] = useState(0);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [say, setSay] = useState(0);
  const [clip, setClip] = useState(false);
  const [angle, setAngle] = useState(35);

  const root = useRef<HTMLDivElement>(null), field = useRef<HTMLCanvasElement>(null), ghost = useRef<HTMLSpanElement>(null), how = useRef<HTMLElement>(null);
  const board = useRef<SVGSVGElement>(null), audio = useRef<HTMLAudioElement>(null), video = useRef<HTMLVideoElement>(null), ask = useRef<HTMLInputElement>(null);
  const live = useRef({ text, shape, demo, step, pinned, lang, pan, say });
  live.current = { text, shape, demo, step, pinned, lang, pan, say };
  const eng = useRef<Engine | null>(null);
  const api = useRef<{ go: (i: number) => void; burst: () => void; drawRay: (t: number, on: boolean) => void; play: () => void }>(null);

  useEffect(() => {
    const el = root.current; if (!el) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const n = window.innerWidth < 700 ? 1500 : 2800;
    const e: Engine = {
      n, r: [], pos: new Float32Array(n * 3), spd: new Float32Array(n), goal: [], cur: 0,
      mouse: { x: 0, y: 0, px: -999, py: -999 }, mx: 0, my: 0, rz: 0, sx: 0, sy: 0, rib: [0, 0], vel: 0,
      next: { q: 0, pan: 4200, say: 2200 }, t0: 0, last: 0, raf: 0, hold: false, saidPick: false, touched: false, dragging: false, ang: 35, voice: -1, userPaused: false, still: mq.matches,
    };
    eng.current = e;
    for (let i = 0; i < n; i++) { e.r.push([Math.random(), Math.random(), Math.random(), Math.random()]); e.spd[i] = .03 + Math.random() * .07; for (let k = 0; k < 3; k++) e.pos[i * 3 + k] = (Math.random() - .5) * 4; }
    const target = (s: number) => { e.cur = s; e.goal = e.r.map((r, i) => SHAPE[s](i, n, r)); };
    const settle = () => { for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) e.pos[i * 3 + k] = e.goal[i][k]; };
    target(0);
    const seen = (x: Element | null) => { if (!x) return false; const b = x.getBoundingClientRect(); return b.bottom > 0 && b.top < window.innerHeight; };

    const drawField = (t: number, on: boolean) => {
      const c = field.current; if (!c) return; const d = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight; if (!W) return;
      if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
      const g = c.getContext("2d"); if (!g) return;
      const phone = W < 900, cx = phone ? W * .5 : W * .7, cy = phone ? H * .27 : H * .44, S = (phone ? Math.min(W * .34, H * .2) : Math.min(W * .25, H * .37)) * (e.cur === 1 ? .78 : 1);
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
      e.mx = mix(e.mx, e.mouse.x, .06); e.my = mix(e.my, e.mouse.y, .06);
      const flat = e.cur === 3, ry = (flat ? Math.sin(t * .4) * .35 : t * .32) + e.mx * 1.6, rx = (e.cur === 1 ? .62 : e.cur === 2 ? .72 : e.cur === 4 ? .3 : .12) + e.my * .6;
      e.rx = mix(e.rx === undefined ? rx : e.rx, rx, .05);
      const rz = e.cur === 0 ? .42 : e.cur === 4 ? -.4 : 0; e.rz = mix(e.rz, rz, .05);
      const a = Math.cos(ry), b = Math.sin(ry), ce = Math.cos(e.rx), f = Math.sin(e.rx), h = Math.cos(e.rz), k = Math.sin(e.rz), box = c.getBoundingClientRect(), mx = e.mouse.px - box.left, my = e.mouse.py - box.top;
      const col = ["#c8eb8a", "#a6d99a", "#eff5eb"], P = e.pos;
      for (let q = 0; q < 3; q++) {
        g.fillStyle = col[q];
        for (let i = q; i < n; i += 3) {
          const G = e.goal[i], j = i * 3; let gy = G[1];
          if (e.cur === 2) { const R = Math.hypot(G[0], G[2]); gy = Math.sin(R * 9 - t * 3.2) * .17 * (1 - R * .42); }
          if (on) { const u = e.spd[i]; P[j] += (G[0] - P[j]) * u; P[j + 1] += (gy - P[j + 1]) * u; P[j + 2] += (G[2] - P[j + 2]) * u; }
          const x = P[j] * a + P[j + 2] * b, z0 = -P[j] * b + P[j + 2] * a, y = P[j + 1] * ce - z0 * f, z = P[j + 1] * f + z0 * ce, p = 3.2 / (3.2 + z), X = x * h - y * k, Y = x * k + y * h;
          let sx = cx + X * S * p, sy = cy - Y * S * p;
          const dx = sx - mx, dy = sy - my, D = dx * dx + dy * dy;
          if (D < 12100) { const m = Math.sqrt(D) || 1, F = (110 - m) * .42; sx += dx / m * F; sy += dy / m * F; }
          g.globalAlpha = clamp(.95 - (z + 1) * .36, .14, 1); const r = (phone ? 1.7 : 2.3) * p; g.fillRect(sx, sy, r, r);
        }
      }
      g.globalAlpha = 1;
    };

    const drawLine = (t: number, on: boolean) => {
      const hw = how.current; if (!hw) return;
      const s = live.current, b = hw.getBoundingClientRect(), all = (x: string) => el.querySelectorAll<HTMLElement>(x);
      const stk = el.querySelector<HTMLElement>("[data-stk]"), stage = el.querySelector<HTMLElement>("[data-stage]"); if (!stk || !stage) return;
      const W = stk.clientWidth, H = stk.clientHeight, small = window.innerWidth <= 900; let p: number;
      if (s.pinned) p = clamp(-b.top / Math.max(1, b.height - H) * 4, -.4, 4);
      else if (on) { const c = (t / 5) % 4, fr = c % 1; p = Math.floor(c) + (fr < .75 ? .08 + fr / .75 * .48 : .56 + (fr - .75) / .25 * .44); }
      else p = .4;
      if (!on) p = clamp(Math.floor(p), 0, 3) + .45;
      const k = small ? Math.min(W / 390, Math.max(.6, (H - 310) / 470)) : Math.min(W / 1440, H / 810), vw = small ? 390 : 1440, oy = small ? 84 - 58 * k : clamp((H - 810 * k) / 2, 0, 46);
      const fit = "translate(" + ((W - vw * k) / 2).toFixed(1) + "px," + oy.toFixed(1) + "px) scale(" + k.toFixed(4) + ")"; if (stage.style.transform !== fit) stage.style.transform = fit;
      e.sx = mix(e.sx, on ? e.mouse.x : 0, .07); e.sy = mix(e.sy, on ? e.mouse.y : 0, .07); stk.style.setProperty("--mx", e.sx.toFixed(3)); stk.style.setProperty("--my", e.sy.toFixed(3));
      paintScenes(el, p);
      p = Math.max(0, p);
      const put = (i: number, q: Vec) => (small ? SMALL[i](q) : q), st = Math.min(3, Math.floor(p)), fr = p - st, go = st < 3 ? ease(clamp((fr - .62) / .38, 0, 1)) : 0, nx = Math.min(3, st + 1); let d = "";
      for (let i = 0; i <= 280; i++) { const u = i / 280, q = put(st, LINE[st](u, t)), w = go ? put(nx, LINE[nx](u, t)) : q; d += (i ? "L" : "M") + mix(q[0], w[0], go).toFixed(1) + " " + mix(q[1], w[1], go).toFixed(1); }
      const cyc = on ? (t * .24) % 1.12 : .21, run = Math.min(1, cyc), far = on ? (t * .07) % 1 : .4;
      const ballAt = (i: number) => put(i, i === 0 ? [745, 548 + (on ? Math.sin(t * 3) * 9 : 0)] : i === 1 ? LINE[1](.5 + .22 * Math.sin(t * .8), t) : i === 2 ? LINE[2](run, t) : [724 + far * 592, 468]);
      const m = ballAt(st), o = ballAt(nx), z = small ? .62 : 1, c = el.querySelector("[data-ball]"), ln = el.querySelector("[data-line]"), thick = [22, 18, 7, 18];
      const pop = st === 2 ? clamp(Math.min(cyc, 1.12 - cyc) * 25, 0, 1) : 1;
      if (ln && c) {
        ln.setAttribute("d", d); ln.setAttribute("stroke-width", (mix(thick[st], thick[nx], go) * z).toFixed(1));
        c.setAttribute("cx", mix(m[0], o[0], go).toFixed(1)); c.setAttribute("cy", mix(m[1], o[1], go).toFixed(1));
        c.setAttribute("r", (mix(st === 3 ? 14 : 22, nx === 3 ? 14 : 22, go) * z * mix(pop, 1, go)).toFixed(1)); c.setAttribute("stroke-width", String(6 * z));
      }
      all("[data-bar]").forEach((x, i) => { x.style.width = clamp(p - i, 0, 1) * 100 + "%"; });
      if (st === 0) { const typed = el.querySelector("[data-typed]"), x = TYPED.slice(0, on ? Math.round(clamp((p + .05) / .42, 0, 1) * TYPED.length) : 99); if (typed && typed.textContent !== x) typed.textContent = x; }
      if (st < 2) {
        const v = on ? Math.floor(t / 1.9) % 12 : 0;
        if (v !== e.voice) { e.voice = v; all("[data-sw]").forEach((x) => { const i = Number(x.dataset.sw); x.setAttribute("data-on", String(small ? i >> 1 === v >> 1 : i === v)); }); all("[data-cap]").forEach((x, i) => x.setAttribute("data-on", String(i === v >> 1))); }
      }
      if (st === 1 || st === 2) {
        if (e.plotted !== small) {
          e.plotted = small; const fmt = (q: Vec) => { const w = put(2, q); return w[0].toFixed(1) + " " + w[1].toFixed(1); };
          el.querySelector("[data-ax]")?.setAttribute("d", "M" + fmt([100, 484]) + "L" + fmt([1350, 484]));
          const tops = HOPS.map(([w, hh], i): Vec => [130 + (HOP_AT[i] + w / 2) * 1200, 470 - hh]);
          el.querySelectorAll("[data-pk]").forEach((x, i) => x.setAttribute("d", "M" + fmt([tops[i][0], 470]) + "L" + fmt(tops[i])));
          el.querySelectorAll("[data-pt]").forEach((x, i) => { const w = put(2, tops[i]); x.setAttribute("x", String(w[0])); x.setAttribute("y", String(w[1] - 26 * z)); x.setAttribute("font-size", small ? "14" : "22"); });
          el.querySelectorAll("[data-gh]").forEach((x, i) => { const w = put(2, LINE[2]((i + .5) / 13, 0)); x.setAttribute("cx", String(w[0])); x.setAttribute("cy", String(w[1])); x.setAttribute("r", String(12 * z)); });
        }
        const [hh, v] = hop(run), E = [1, .6, .36][hh], up = E * 4 * v * (1 - v), val = [up, E - up, 1 - E];
        all("[data-en]").forEach((x, i) => { x.style.transform = "scaleX(" + val[i].toFixed(3) + ")"; });
      }
      if (st > 1) { const fill = el.querySelector<HTMLElement>("[data-fill]"); if (fill) fill.style.width = far * 100 + "%"; }
      const show = Math.min(3, Math.floor(p + .22)); if (show !== s.step) setStep(show);
    };

    const drawRay = (t: number, on: boolean) => {
      const bd = board.current; if (!bd) return;
      const at = (k: string) => bd.querySelector(`[data-ray="${k}"]`), set = (k: string, o: Record<string, string>) => { const x = at(k); if (x) for (const key in o) x.setAttribute(key, o[key]); }, f = (v: number) => v.toFixed(1);
      const i = e.ang * Math.PI / 180, q = 4 / 3 * Math.sin(i), total = q >= 1, r = total ? i : Math.asin(q), L = 46, sx = 80 - L * Math.sin(i), sy = 60 + L * Math.cos(i), ex = 80 + L * Math.sin(r), ey = total ? 60 + L * Math.cos(r) : 60 - L * Math.cos(r), deg = Math.round(e.ang), out = Math.round(r * 180 / Math.PI);
      set("in", { d: "M" + f(sx) + " " + f(sy) + "L80 60" }); set("out", { d: "M80 60L" + f(ex) + " " + f(ey), stroke: total ? "#ff8b7e" : "#80d6ae" });
      set("knob", { cx: f(sx), cy: f(sy) }); set("halo", { cx: f(sx), cy: f(sy), r: f(7 + (on ? Math.sin(t * 4) * 1.4 : 0)) });
      const u = (t * .7) % 2; set("pulse", u < 1 ? { cx: f(mix(sx, 80, u)), cy: f(mix(sy, 60, u)) } : { cx: f(mix(80, ex, u - 1)), cy: f(mix(60, ey, u - 1)) });
      const w = (x: Element | null, s: string) => { if (x && x.textContent !== s) x.textContent = s; };
      set("degin", { y: total ? "106" : "84" }); w(at("degin"), deg + "°"); w(at("degout"), total ? "" : out + "°");
      w(el.querySelector("[data-rayline]"), total ? "Past 48.6° nothing gets out. All the light bounces back into the water." : "Light speeds up in air, so it bends away: " + deg + "° becomes " + out + "°.");
    };

    const play = () => { const v = video.current; if (v) { e.userPaused = false; v.play().catch(() => {}); } };
    const go = (i: number) => {
      target(i); setShape(i); setSent(false);
      if (e.still) { settle(); if (ghost.current) ghost.current.textContent = ASKS[i][0]; drawField(0, false); }
    };
    const burst = () => { if (e.still) return; for (let i = 0; i < n * 3; i++) e.pos[i] += (Math.random() - .5) * 2.6; };
    api.current = { go, burst, drawRay, play };

    const frame = (ms: number, dt = 16) => {
      const s = live.current, t = Math.max(0, ms) / 1000, on = !e.still;
      if (seen(field.current)) drawField(t, on);
      if (on && s.demo && !s.text) {
        const q = ASKS[s.shape][0], at = ms - e.next.q, cnt = Math.floor(at / 42);
        if (ghost.current) { const c = q.slice(0, cnt); if (ghost.current.textContent !== c) ghost.current.textContent = c; }
        if (at > 5600) { e.next.q = ms; go((s.shape + 1) % 5); }
      }
      const top = el.getBoundingClientRect().top, dv = e.top === undefined ? 0 : top - e.top; e.top = top; e.vel = mix(e.vel, clamp(Math.abs(dv), 0, 60), .12);
      if (on) el.querySelectorAll<HTMLElement>("[data-rib]").forEach((r, i) => { const half = r.scrollWidth / 2; if (!half) return; e.rib[i] = (e.rib[i] + (dt * .06 + e.vel * .55)) % half; const x = r.dataset.rib === "-1" ? -e.rib[i] : e.rib[i] - half; r.style.transform = "translateX(" + x.toFixed(1) + "px)"; });
      if (seen(how.current)) drawLine(t, on);
      const v = video.current;
      if (v && on) {
        const b = v.getBoundingClientRect(), vis = b.top < window.innerHeight * .75 && b.bottom > 80;
        if (vis !== e.vis) { e.vis = vis; if (vis && s.lang === null && !e.userPaused) play(); else if (!vis && !v.paused) v.pause(); }
      }
      if (on && ms > e.next.pan) { e.next.pan = ms + 4200; if (!e.hold && seen(el.querySelector("#everyone"))) setPan((s.pan + 1) % 4); }
      if (on && ms > e.next.say) { e.next.say = ms + 2200; if (!e.saidPick && seen(el.querySelector("#voices"))) setSay((s.say + 1) % 6); }
      if (seen(board.current)) { if (on && !e.touched) e.ang = 35 + Math.sin(t * .7) * 21; drawRay(t, on); }
    };

    const start = () => {
      cancelAnimationFrame(e.raf); e.still = mq.matches; e.t0 = performance.now(); e.last = e.t0; e.next = { q: 0, pan: 4200, say: 2200 };
      if (e.still) { settle(); if (ghost.current) ghost.current.textContent = ASKS[live.current.shape][0]; frame(0); return; }
      const loop = (now: number) => { frame(now - e.t0, Math.min(50, now - e.last)); e.last = now; e.raf = requestAnimationFrame(loop); };
      e.raf = requestAnimationFrame(loop);
    };
    const onMove = (ev: PointerEvent) => { e.mouse.x = ev.clientX / window.innerWidth - .5; e.mouse.y = ev.clientY / Math.min(window.innerHeight, 900) - .5; e.mouse.px = ev.clientX; e.mouse.py = ev.clientY; };
    const onSize = () => { setPinned(window.innerHeight < 2000); if (e.still) frame(0); };
    const onScroll = () => { if (e.still) frame(0); };
    const onMq = () => start();
    window.addEventListener("pointermove", onMove); window.addEventListener("resize", onSize); window.addEventListener("scroll", onScroll, { passive: true }); mq.addEventListener("change", onMq);
    onSize(); start();
    return () => { cancelAnimationFrame(e.raf); window.removeEventListener("pointermove", onMove); window.removeEventListener("resize", onSize); window.removeEventListener("scroll", onScroll); mq.removeEventListener("change", onMq); };
  }, []);

  useEffect(() => { const v = video.current; if (v) v.muted = muted; }, [muted]);

  const q = query.trim().toLowerCase();
  const hits = useMemo(() => q
    ? topics.filter((x) => x.name.toLowerCase().includes(q)).sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q))
    : STARTERS.map((name) => topics.find((x) => x.name === name)).filter((x): x is LandingTopic => !!x), [q, topics]);
  const sceneLabel = (SCENES.find((x) => time < x[1]) ?? SCENES[4])[2];

  const jump = (hash: string, focusAsk = false) => (ev: React.MouseEvent) => {
    const to = hash === "#top" ? root.current : document.querySelector(hash); if (!to) return;
    ev.preventDefault();
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (hash === "#top") window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" }); else to.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
    if (focusAsk) ask.current?.focus({ preventScroll: true });
    history.replaceState(null, "", hash);
  };
  const toggle = () => { const v = video.current, e = eng.current; if (!v || !e) return; if (v.paused) api.current?.play(); else { e.userPaused = true; v.pause(); } };
  const pickPan = (i: number) => () => setPan((p) => (p === i ? p : i));
  const aim = (ev: ReactPointerEvent<SVGSVGElement>) => {
    const s = board.current, e = eng.current, m = s?.getScreenCTM(); if (!m || !e) return;
    const x = (ev.clientX - m.e) / m.a, y = (ev.clientY - m.f) / m.d; e.touched = true;
    e.ang = clamp(Math.atan2(80 - x, Math.max(4, y - 60)) * 180 / Math.PI, 10, 60); api.current?.drawRay(0, true);
  };
  const panProps = (i: number) => ({ type: "button" as const, "aria-pressed": pan === i, onClick: pickPan(i), onMouseEnter: pickPan(i), onFocus: pickPan(i) });

  return (
    <div className="lp" id="top" ref={root}>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="nav" aria-label="Main">
        <a href="#top" onClick={jump("#top")} aria-label="xplAIn home" className="nav-home"><Tile /><span>xpl<span className="lp-ai">AI</span>n</span></a>
        <a className="opt" href="#how" onClick={jump("#how")}>How it works</a>
        <a className="opt" href="#watch" onClick={jump("#watch")}>Watch one</a>
        <a className="opt" href="#everyone" onClick={jump("#everyone")}>Who it’s for</a>
        <a className="opt" href="#find" onClick={jump("#find")}>Topics</a>
        <Link href="/login">Sign in</Link>
        <a className="go opt" href="#top" onClick={jump("#top", true)}>Ask something</a>
      </header>

      <main id="main">
        <section className="dk hero">
          <canvas ref={field} aria-hidden="true" className="hero-field" />
          <div className="w hero-in">
            <h1 aria-label="Ask a question. Watch the answer move.">
              <span aria-hidden="true">
                {[["Ask", 0], ["a", .06], ["question.", .12]].map(([w, d]) => <span key={w}><span className="mask"><span style={{ animationDelay: `${d}s` }}>{w}</span></span>{" "}</span>)}<br />
                <span className="mask"><span style={{ animationDelay: ".24s" }}>Watch</span></span> <span className="mask"><span style={{ animationDelay: ".3s" }}>the</span></span><br />
                <span className="mask"><span style={{ animationDelay: ".36s" }}>answer</span></span> <span className="mask"><span className="lime" style={{ animationDelay: ".42s" }}>move.</span></span>
              </span>
            </h1>
            <div className="hero-row">
              <div className="hero-ask">
                <form className="ask" onSubmit={(ev) => { ev.preventDefault(); api.current?.burst(); setText((t) => t || ASKS[shape][0]); setDemo(false); setSent(true); }}>
                  <label htmlFor="ask" className="sr-only">What do you want explained?</label>
                  <input id="ask" ref={ask} autoComplete="off" value={text}
                    onChange={(ev) => { const v = ev.target.value, k = ASKS.findIndex((a) => a[1].test(v)); if (k >= 0 && k !== eng.current?.cur) api.current?.go(k); setText(v); setSent(false); setDemo(false); }} />
                  {!text && <span className="ghost" aria-hidden="true" ref={ghost}>{ASKS[0][0]}</span>}
                  <button className="pill" type="submit" aria-label="Explain it"><span className="lbl">Explain it</span><Arrow /></button>
                </form>
                <p aria-live="polite" className="ask-note">
                  {sent ? <>Good question. <Link href="/login">Sign in</Link> and watch it grow into a video.</> : "Maths, science and more, in six Indian languages"}
                </p>
              </div>
              <div className="dots" role="group" aria-label="Example questions">
                {ASKS.map(([q], i) => (
                  <button key={q} type="button" aria-label={q} aria-pressed={shape === i}
                    onClick={() => { const e = eng.current; api.current?.burst(); api.current?.go(i); if (e) e.next.q = performance.now() - e.t0; setText(""); setDemo(true); }}><i /></button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Some of the topics and exams covered" className="ribbons">
          <div className="ribbons-tilt">
            <div className="rib-a"><div className="rib" data-rib="-1">{[false, true].map((dup) => <span key={String(dup)} aria-hidden={dup || undefined}>{RIB_A.concat(RIB_A).map((t, i) => <em key={i}>{t}<i /></em>)}</span>)}</div></div>
            <div className="rib-b"><div className="rib" data-rib="1">{[false, true].map((dup) => <span key={String(dup)} aria-hidden={dup || undefined}>{RIB_B.concat(RIB_B).map((t, i) => <em key={i}>{t}<i /></em>)}</span>)}</div></div>
          </div>
        </section>

        <section id="how" ref={how} style={{ height: pinned ? "calc(100svh + 3600px)" : "auto" }}>
          <div className="stk" data-stk="" style={{ height: pinned ? "100svh" : "900px" }}>
            <div className="stage" data-stage="" aria-hidden="true">
              <Item s={0} rot={-5} x={120} y={112} w={400} px={14} py={66} d={-26} ps={.52}>
                <div className="bo scan-card">
                  <div className="card notebook">
                    <span className="margin" />
                    <p className="chalk-q">A ball is dropped from 1 m. Why does it bounce lower each time?</p>
                    <svg width="150" height="62" viewBox="0 0 150 62" fill="none" stroke="#2f6b2f" strokeWidth="2.5" strokeLinecap="round" className="bounce-sketch"><path d="M4 58H146M10 8Q24 14 34 58Q54 -8 82 58Q98 14 116 58" strokeDasharray="1 5" /><circle cx="10" cy="8" r="6" fill="#c8eb8a" /></svg>
                    <span className="scanline" />
                  </div>
                  <svg viewBox="0 0 400 280" width="400" height="280" fill="none" stroke="#18201a" strokeWidth="4" strokeLinecap="round" className="corners"><path d="M2 34V14A12 12 0 0 1 14 2H34" /><path d="M366 2H386A12 12 0 0 1 398 14V34" /><path d="M398 246V266A12 12 0 0 1 386 278H366" /><path d="M34 278H14A12 12 0 0 1 2 266V246" /></svg>
                </div>
              </Item>
              <Item s={0} rot={4} x={975} y={96} w={350} px={30} py={226} d={18} ps={.48}>
                <div className="card bo chapters" style={{ animationDelay: "-2s" }}>
                  <p>Class 11 Physics</p>
                  {CHAPTERS.map((name, i) => <div key={name} className="chp" data-on={String(i === 2)}><i />{name}</div>)}
                </div>
              </Item>
              <Item s={0} rot={0} x={860} y={540} w={500} px={16} py={378} d={34} ps={.716}>
                <div className="typer"><span className="typer-text"><span data-typed="">Why does it bounce lower?</span><span className="caret" /></span><span className="typer-go"><Arrow size={22} /></span></div>
              </Item>
              <Item s={1} rot={0} x={120} y={92} w={1200} px={16} py={62} d={-16} ps={1}>
                <div className="caps">{LINES.map(([code, line]) => <p key={code} className="cap" data-cap="" lang={code}>{line}</p>)}</div>
              </Item>
              <Item s={1} rot={0} x={790} y={530} w={560} px={16} py={284} d={24} ps={1}>
                <div className="sws">{NAMES.map((name, i) => <div key={name} className={`sw${i % 2 ? " nop" : ""}`} data-sw={i}><span>{name}</span><Bars style={{ "--h": "18px" } as CSSProperties} /></div>)}</div>
              </Item>
              <Item s={2} rot={0} x={740} y={84} w={600} px={150} py={52} d={-18} ps={.42}>
                <p className="formula"><em>h</em><sub>n</sub> = 0.6<sup>n</sup> × 1 m</p>
                <p className="nop formula-note">Each bounce reaches 60% of the last</p>
              </Item>
              <Item s={2} rot={0} x={820} y={560} w={520} px={16} py={330} d={16} ps={.688}>
                <div className="energy">
                  {[["Energy of height", "#a6d99a"], ["Energy of motion", "#c8eb8a"], ["Lost as heat, sound", "#ff8b7e"]].map(([label, color], i) => (
                    <div key={label} className="en"><span>{label}</span><span><b data-en={i} style={{ background: color }} /></span></div>
                  ))}
                </div>
              </Item>
              <Item s={3} rot={0} x={690} y={96} w={660} px={16} py={196} d={0} ps={.542}>
                <div className="mini-video">
                  <svg viewBox="0 0 660 410" width="660" height="410" fill="none" stroke="#a6d99a" strokeOpacity=".32" strokeWidth="3"><path d="M40 300H620" /><path d="M60 300Q170 -100 290 300Q380 60 470 300Q530 156 590 300" strokeDasharray="2 9" strokeLinecap="round" /></svg>
                  <p lang="hi-Latn">Har bounce mein thodi energy kam ho jaati hai</p>
                  <div className="mini-track"><span data-fill="" /></div>
                </div>
              </Item>
              <Item s={3} rot={-3} x={120} y={112} w={470} px={16} py={72} d={-30} ps={.74}>
                <div className="bo bubble"><Bars style={{ "--h": "30px", "--bw": "4px", color: "#2f6b2f" } as CSSProperties} />But where does the energy go?</div>
              </Item>
              <Item s={3} rot={3} x={190} y={232} w={440} px={0} py={0} d={-14} ps={1} nop>
                <div className="slate-card">
                  <svg viewBox="0 0 440 240" width="440" height="240" fill="none" strokeLinecap="round" strokeWidth="4">
                    <path d="M40 190H170M100 60V176M90 162L100 178L110 162" stroke="#faf9f3" /><circle cx="100" cy="44" r="14" stroke="#ffe463" />
                    <path d="M62 206L50 218M92 206L86 222M122 206L130 220M150 204L164 216" stroke="#ff8b7e" />
                    <g fontFamily="BoardHand, cursive" fontWeight="600" fontSize="31" fill="#faf9f3"><text x="192" y="76">At each bounce:</text><text x="192" y="124" fill="#80d6ae">60% bounces back</text><text x="192" y="172" fill="#ff8b7e">40% → heat, sound</text></g>
                  </svg>
                </div>
              </Item>
              <Item s={3} rot={0} x={690} y={536} w={660} px={16} py={432} d={14} ps={.542}>
                <div className="acts">
                  <span className="act"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5v5h5M4.6 10A8 8 0 1 1 4 13" /></svg>Rewind</span>
                  <span className="act"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5v14M15 5v14" /></svg>Pause</span>
                  <span className="act"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4" /></svg>Ask</span>
                  <span className="act"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 4L10 15M21 4l-6 17-5-6-7-4Z" /></svg>Send</span>
                </div>
              </Item>
              <Item s={3} rot={-2} x={930} y={636} w={420} px={0} py={0} d={30} ps={1} nop>
                <div className="card bo copied" style={{ animationDelay: "-3s" }}>
                  <span className="copied-leaf"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg></span>
                  <span><b>Link copied</b>Why a ball bounces lower each time</span>
                </div>
              </Item>
              <svg aria-hidden="true">
                <g data-plot="" opacity="0">
                  <path data-ax="" fill="none" stroke="#b9c9b9" strokeOpacity=".5" strokeWidth="2" />
                  {["1 m", "60 cm", "36 cm"].map((k) => <g key={k}><path data-pk="" fill="none" stroke="#b9c9b9" strokeOpacity=".6" strokeWidth="2" strokeDasharray="3 7" /><text data-pt="" textAnchor="middle" fontSize="22" fontWeight="500" fill="#eff5eb">{k}</text></g>)}
                  {Array.from({ length: 13 }, (_, i) => <circle key={i} data-gh="" r="12" fill="#c8eb8a" fillOpacity=".22" />)}
                </g>
                <path data-line="" d="M370 190H630" fill="none" stroke="#2f6b2f" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
                <circle data-ball="" cx="745" cy="555" r="22" fill="#c8eb8a" stroke="#18201a" strokeWidth="6" />
              </svg>
            </div>
            <div className="w steps-wrap">
              <div className="steps">
                {STEPS.map(([title, body], i) => (
                  <div key={title} className="step" data-on={String(step === i)} data-past={String(step > i)} aria-hidden={step !== i || undefined}>
                    <h2>{title}</h2><p className="big">{body}</p>
                  </div>
                ))}
              </div>
              <div className="step-bars" aria-hidden="true">{STEPS.map(([title]) => <span key={title}><span /><span data-bar="" /></span>)}</div>
            </div>
          </div>
        </section>

        <section className="dk watch" id="watch">
          <div className="w two watch-head"><h2 className="v-up">Go on, interrupt it.</h2><p className="big fog">Lost at a step? Ask out loud. The video pauses, a live tutor picks up the chalk, and you carry on when it makes sense.</p></div>
          <div className="w">
            <div className="v-sc player">
              <div className="vid">
                <video ref={video} src="/landing/luna-test-hinglish.mp4" poster="/landing/thermodynamics-poster.webp" preload="auto" playsInline muted
                  aria-label="Sample lesson in Hinglish: work done in a thermodynamic cycle"
                  onTimeUpdate={(ev) => setTime(ev.currentTarget.currentTime)} onPlay={() => { setPlaying(true); setLang(null); }} onPause={() => setPlaying(false)} onClick={toggle} />
                {lang && (
                  <div className="in slate-fill">
                    <svg viewBox="0 0 640 336" width="100%" height="100%" role="img" aria-label="Chalk drawing: the path from C down to A is a vertical line at one litre, so the work is zero" fill="none" strokeLinecap="round" strokeLinejoin="round">
                      <path className="dr" pathLength={1} d="M90 30V284H330" stroke="#faf9f3" strokeWidth="3" />
                      <path className="dr" pathLength={1} d="M170 204H280" stroke="#80d6ae" strokeWidth="3" style={{ animationDelay: ".25s" }} />
                      <path className="dr" pathLength={1} d="M280 204Q200 164 170 76" stroke="#faf9f3" strokeWidth="3" strokeOpacity=".6" style={{ animationDelay: ".4s" }} />
                      <path className="dr" pathLength={1} d="M170 76V204M161 190L170 204L179 190" stroke="#ffe463" strokeWidth="6" style={{ animationDelay: ".7s" }} />
                      <g fill="#faf9f3" fontFamily="BoardHand, cursive" fontWeight="600" fontSize="30">
                        <text x="60" y="46">P</text><text x="320" y="318">V</text><text x="144" y="72">C</text><text x="142" y="226">A</text><text x="290" y="214">B</text><text x="150" y="318" fill="#ffe463">1 L</text>
                        <text className="in" x="372" y="104" fontSize="34" style={{ animationDelay: ".8s" }}>V stays at 1 L</text>
                        <text className="in" x="372" y="152" fontSize="34" style={{ animationDelay: "1.1s" }}>so no change in V</text>
                        <text className="in" x="372" y="218" fontSize="46" fill="#ffe463" style={{ animationDelay: "1.4s" }}>W = P × 0 = 0</text>
                      </g>
                    </svg>
                  </div>
                )}
                {muted && !lang && (
                  <button type="button" className="pill unmute" onClick={() => { const v = video.current; if (v) { v.muted = false; v.currentTime = 0; } setMuted(false); setLang(null); api.current?.play(); }}>
                    <Bars count={3} />Play with sound
                  </button>
                )}
              </div>
              <div className="controls">
                <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="ctl"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playing ? PAUSE : PLAY} /></svg></button>
                <div className="scrub">
                  <input className="scr" type="range" min="0" max={VIDEO_LENGTH} step="0.1" value={time} aria-label="Move through the lesson" aria-valuetext={sceneLabel}
                    onChange={(ev) => { const x = Number(ev.target.value); if (video.current) video.current.currentTime = x; setTime(x); setLang(null); }} />
                  <div className="segs">{SCENES.map(([a, b]) => <span key={a} style={{ flex: `${(b - a).toFixed(1)} 1 0` }}><span style={{ width: clamp((time - a) / (b - a) * 100, 0, 100) + "%" }} /></span>)}</div>
                </div>
              </div>
            </div>
            <div className="doubts">
              {!lang ? (
                <>
                  <p className="fog">Ask this one, in your language</p>
                  <div className="doubt-list">
                    {Object.keys(DOUBT).map((code) => (
                      <button key={code} type="button" className="q" lang={code} onClick={() => { const v = video.current; if (v) { v.pause(); v.currentTime = 39; } setLang(code); setTime(39); }}>{DOUBT[code][0]}</button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="in answer">
                  <Bars count={7} step={.1} style={{ "--h": "34px", "--bw": "5px", color: "#c8eb8a" } as CSSProperties} />
                  <p className="big" aria-live="polite" lang={lang}>{DOUBT[lang][1]}</p>
                  <button type="button" className="pill" onClick={() => { setLang(null); api.current?.play(); }}>Got it, carry on</button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section id="everyone" className="everyone">
          <div className="w">
            <h2 className="v-up">For anyone who’s ever said “wait, why?”</h2>
            <div className="pans" onMouseEnter={() => { if (eng.current) eng.current.hold = true; }} onMouseLeave={() => { const e = eng.current; if (e) { e.hold = false; e.next.pan = performance.now() - e.t0 + 4200; } }}>
              <button {...panProps(0)} className="pan pan-lime">
                <span className="art" aria-hidden="true"><Bars count={7} step={.12} style={{ "--h": "190px", "--bw": "18px", gap: 12, color: "#2f6b2f" } as CSSProperties} /></span>
                <b>Learning it</b><span className="txt">Ask about any topic and get a video made for your class and language. Then ask the tutor whatever it left out.</span>
              </button>
              <button {...panProps(1)} className="pan dk pan-ink">
                <span className="art" aria-hidden="true">
                  <svg viewBox="0 0 320 240" width="78%" className="leaves" fill="#c8eb8a">
                    {Array.from({ length: 24 }, (_, i) => <g key={i} transform={`translate(${(i % 6) * 54} ${Math.floor(i / 6) * 60})`}><path d="M0 22C0 8 10 0 34 0C34 14 24 22 0 22Z" style={{ animationDelay: `${(i * .09).toFixed(2)}s` }} /></g>)}
                  </svg>
                </span>
                <b>Cracking an exam</b><span className="txt">{examCount} exams, from JEE and NEET to olympiads, law and SSC. Watch a topic, then practise it with worked answers.</span>
              </button>
              <button {...panProps(2)} className="pan pan-leaf">
                <span className="art" aria-hidden="true">
                  <span className="projector"><span className="slides">
                    <svg viewBox="0 0 160 100" width="33.333%" height="100%" fill="none" stroke="#c8eb8a" strokeWidth="3" strokeLinecap="round"><path d="M20 80H140M28 88V16" stroke="#99ad9c" strokeWidth="1.5" /><path d="M34 74Q80 -20 130 74" /></svg>
                    <svg viewBox="0 0 160 100" width="33.333%" height="100%" fill="none" stroke="#c8eb8a" strokeWidth="3" strokeLinecap="round"><circle cx="80" cy="50" r="32" /><path d="M80 50L103 28M80 50H112" stroke="#ffe463" /></svg>
                    <svg viewBox="0 0 160 100" width="33.333%" height="100%" fill="none" stroke="#c8eb8a" strokeWidth="3" strokeLinecap="round"><path d="M14 50C26 10 40 10 52 50S78 90 90 50S116 10 128 50S140 80 146 68" /></svg>
                  </span></span>
                </span>
                <b>Teaching a class</b><span className="txt">Turn a chapter into videos, practice and worksheets. Show it on the projector, then share one link.</span>
              </button>
              <button {...panProps(3)} className="pan pan-mint">
                <span className="art" aria-hidden="true"><span className="homework">Q4. A ball is thrown up at 20 m/s. How high does it go?<span /></span></span>
                <b>Helping at home</b><span className="txt">Take a photo of the homework question and get it explained step by step, even if it’s been a while since school.</span>
              </button>
            </div>
          </div>
        </section>

        <section id="find" className="find">
          <div className="w">
            <h2 className="v-up">What’s on your mind?</h2>
            <label htmlFor="find-q" className="find-label">Search school chapters and {examCount} exams</label>
            <input id="find-q" type="search" autoComplete="off" value={query} onChange={(ev) => { setQuery(ev.target.value); setPick(null); }} placeholder="Try light, genes, matrices, NEET" />
            <div className="results">
              {hits.slice(0, 6).map((x, i) => (
                <button key={x.name + x.meta} type="button" className="row" aria-pressed={pick === x.name} onClick={() => setPick(x.name)} style={{ animationDelay: `${i * 40}ms` }}><b>{x.name}</b><small>{x.meta}</small></button>
              ))}
              <p aria-live="polite" className="find-note">
                {pick ? <>{pick} it is. <Link href="/login">Sign in</Link> and it starts growing.</>
                  : !q ? "A few to start with" : !hits.length ? "Not in the list yet. Ask it as a question instead." : hits.length > 6 ? `${hits.length - 6} more. Keep typing to narrow it down.` : ""}
              </p>
            </div>
          </div>
        </section>

        <section id="voices" className="voices">
          <div className="w">
            <p className="big">Explained the way you’d hear it from a friend</p>
            <div className="says">{SAYS.map(([code, , word], i) => <span key={code} className="say" lang={code} data-on={String(say === i)} data-past={String(i < say)} aria-hidden={say !== i || undefined}>{word}</span>)}</div>
            <div role="group" aria-label="Narration language" className="langs">
              {SAYS.map(([code, label], i) => <button key={code} type="button" className="lang" lang={code} aria-pressed={say === i} onClick={() => { if (eng.current) eng.current.saidPick = true; setSay(i); }}>{label}</button>)}
            </div>
            <button type="button" className="pill pill-ink" onClick={() => { const a = audio.current; if (!a) return; if (clip) { a.pause(); return; } if (eng.current) eng.current.saidPick = true; setClip(true); setSay(0); a.play().catch(() => setClip(false)); }}>
              <Bars on={clip} style={{ color: "#c8eb8a" }} />{clip ? "Stop" : "Hear Ananya in Hinglish"}
            </button>
            <audio ref={audio} src="/landing/ananya-hinglish.mp4" preload="none" onEnded={() => setClip(false)} onPause={() => setClip(false)} />
          </div>
        </section>

        <section className="dk play" id="play">
          <div className="w two play-in">
            <div>
              <h2>Grab the light.</h2>
              <p className="big play-copy">Drag the yellow ray. The tutor draws diagrams like this one while it talks, with the angles worked out.</p>
              <p data-rayline="" className="rayline">Light speeds up in air, so it bends away: 35° becomes 50°.</p>
              <label htmlFor="tilt" className="sr-only">Angle of the ray in degrees</label>
              <input id="tilt" type="range" min="10" max="60" value={angle} className="tilt"
                onChange={(ev) => { const e = eng.current; if (!e) return; e.touched = true; e.ang = Number(ev.target.value); setAngle(e.ang); api.current?.drawRay(0, false); }} />
            </div>
            <svg className="bd" ref={board} viewBox="0 0 160 120" role="img" aria-label="A ray of light passing from water into air" fill="none" strokeLinecap="round" strokeLinejoin="round"
              onPointerDown={(ev) => { if (eng.current) eng.current.dragging = true; try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch { /* not capturable */ } aim(ev); }}
              onPointerMove={(ev) => { if (eng.current?.dragging) aim(ev); }}
              onPointerUp={() => { const e = eng.current; if (e) { e.dragging = false; setAngle(Math.round(e.ang)); } }}
              onPointerCancel={() => { const e = eng.current; if (e) { e.dragging = false; setAngle(Math.round(e.ang)); } }}>
              <path d="M4 60H156" stroke="#c8eb8a" strokeWidth="1.2" /><path d="M80 12V108" stroke="#faf9f3" strokeWidth=".6" strokeDasharray="2.5 3" />
              <path data-ray="out" d="M80 60L115.2 30.4" stroke="#80d6ae" strokeWidth="1.8" /><path data-ray="in" d="M53.6 97.7L80 60" stroke="#ffe463" strokeWidth="1.8" />
              <circle data-ray="halo" cx="53.6" cy="97.7" r="7" fill="#ffe463" fillOpacity=".2" /><circle data-ray="knob" cx="53.6" cy="97.7" r="3.4" fill="#ffe463" /><circle data-ray="pulse" cx="80" cy="60" r="1.6" fill="#fff" />
              <g fill="#faf9f3" fontFamily="BoardHand, cursive" fontWeight="600" fontSize="8"><text x="6" y="54">Air</text><text x="6" y="71">Water</text><text data-ray="degin" x="84" y="84">35°</text><text data-ray="degout" x="77" y="40" textAnchor="end">50°</text></g>
            </svg>
          </div>
        </section>

        <section id="faq" className="faq">
          <div className="w two faq-in">
            <h2>Before you ask</h2>
            <div>
              {FAQS.map(([q, a]) => (
                <details key={q}><summary>{q}<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>

        <section className="dk end" id="start">
          <svg viewBox="0 0 600 700" aria-hidden="true" fill="none" className="end-sprout">
            <path className="v-gr" pathLength={1} d="M300 700C300 560 250 470 300 340C330 262 330 190 310 90" stroke="#2f6b2f" strokeWidth="16" strokeLinecap="round" />
            <path className="v-lf" style={{ transformOrigin: "100% 100%" }} d="M279 480C160 480 96 420 84 320C204 320 276 380 279 480Z" fill="#2f6b2f" />
            <path className="v-lf" style={{ transformOrigin: "0 100%" }} d="M300 345C316 230 400 170 520 172C516 290 436 356 300 345Z" fill="#a6d99a" />
            <path className="v-lf" style={{ transformOrigin: "100% 100%" }} d="M322 210C236 206 190 160 184 84C270 88 320 134 322 210Z" fill="#c8eb8a" />
          </svg>
          <div className="w end-in"><h2>What are you stuck on?</h2><a className="pill" href="#top" onClick={jump("#top", true)}>Ask your first question</a></div>
          <footer className="w foot">
            <span>xplAIn</span>
            <nav aria-label="Footer">
              <a href="#how" onClick={jump("#how")}>How it works</a><a href="#watch" onClick={jump("#watch")}>Sample lesson</a>
              <a href="#find" onClick={jump("#find")}>Topics</a><a href="#faq" onClick={jump("#faq")}>Questions</a><Link href="/login">Sign in</Link>
            </nav>
          </footer>
        </section>
      </main>
    </div>
  );
}

/** One floating object on the "how it works" stage: desktop position (x, y), phone position (px, py), parallax depth d, phone scale ps. */
function Item({ s, rot, x, y, w, px, py, d, ps, nop, children }: { s: number; rot: number; x: number; y: number; w: number; px: number; py: number; d: number; ps: number; nop?: boolean; children: React.ReactNode }) {
  return (
    <div className={`it${nop ? " nop" : ""}`} data-it={s} data-rot={rot} style={{ "--x": `${x}px`, "--y": `${y}px`, "--w": `${w}px`, "--px": `${px}px`, "--py": `${py}px` } as CSSProperties}>
      <div className="fl" style={{ "--d": d, "--ps": ps } as CSSProperties}>{children}</div>
    </div>
  );
}
