/**
 * Visual spec v0: the structured description of a lesson visual.
 *
 * One spec = one video. It is the thing chat tweaks edit (as JSON patches), the thing the
 * renderers consume, and the cache key: each scene is hashed on its own, so a tweak re-renders
 * only scenes whose hash changed, and an untouched catalogue spec is served from cache instantly.
 */

export type Renderer = "manim" | "manim+rdkit" | "3d" | "svg-motion";
export type Language = "en" | "hi" | "hinglish" | "bn";

export type VisualSpec = {
  version: 0;
  /** Where it came from. Catalogue specs are pre-rendered; teacher forks point back at their base. */
  origin: { kind: "catalogue"; conceptId: string } | { kind: "fork"; baseSpecId: string; conceptId?: string } | { kind: "problem"; problemId: string };
  title: string;
  /** Audience knobs that change narration only (not visuals), so changing them never re-renders animation. */
  audience: { grade: number; board?: "cbse" | "cisce" | "wbbse" | "wbchse"; language: Language; pace: "slow" | "normal" | "quick" };
  style: Style;
  scenes: SceneSpec[];
};

export type Style = {
  theme: "dark-board" | "light-paper";
  /** Named palette roles, so "make the current red" maps to one field, not every object. */
  palette?: Partial<Record<"primary" | "secondary" | "accent" | "positive" | "negative" | "muted", string>>;
  showCaptions: boolean;
};

export type SceneSpec = {
  /** Stable across edits (not the index), so reordering scenes keeps their cache. */
  id: string;
  title: string;
  renderer: Renderer;
  /** Spoken text. Plain words, no LaTeX. */
  narration: string;
  /** Narration is split into beats; each beat may trigger visual steps by id, which is how voice and animation stay in sync. */
  beats?: { text: string; cue?: string[] }[];
  objects: VisualObject[];
  steps: Step[];
  /** Teacher-facing free text for anything the schema can't express yet; the renderer's LLM stage reads it. Keep rare. */
  note?: string;
};

// ── Objects: what is on screen. Small closed vocabulary; renderer-specific escape hatch at the end. ──

type Base = { id: string; label?: string; color?: string; at?: Position };
export type Position = { x: number; y: number } | { anchor: "center" | "left" | "right" | "top" | "bottom"; of?: string; gap?: number };

export type VisualObject =
  | (Base & { type: "text"; text: string; size?: "title" | "body" | "small" })
  | (Base & { type: "math"; tex: string })
  | (Base & { type: "axes"; x: AxisSpec; y: AxisSpec })
  | (Base & { type: "plot"; on: string; fn?: string; points?: [number, number][]; domain?: [number, number] })
  | (Base & { type: "vector"; from: [number, number]; to: [number, number] })
  | (Base & { type: "shape"; shape: "circle" | "rect" | "line" | "arrow" | "polygon"; params: Record<string, number | number[]> })
  | (Base & { type: "circuit"; elements: CircuitElement[] })
  | (Base & { type: "molecule"; smiles?: string; name?: string; view: "2d" | "3d"; highlight?: number[] })
  | (Base & { type: "diagram"; asset: string; parts?: { id: string; label: string }[] })
  | (Base & { type: "table"; rows: string[][]; header?: boolean })
  | (Base & { type: "custom"; renderer: Renderer; code: string });

export type AxisSpec = { label: string; range: [number, number]; step?: number; unit?: string };
export type CircuitElement = { id: string; kind: "cell" | "resistor" | "bulb" | "switch" | "ammeter" | "voltmeter" | "wire" | "rheostat"; from: string; to: string; value?: string };

// ── Steps: what happens, in order. ──

export type Step = {
  id: string;
  action: "show" | "hide" | "transform" | "highlight" | "move" | "trace" | "flow" | "label" | "camera" | "wait";
  targets: string[];
  /** Action-specific parameters, e.g. transform → { into: "obj-id" }, flow → { path: "wire-loop", particles: 8 }. */
  params?: Record<string, unknown>;
  /** Seconds; if omitted the renderer fits it to the cued beat. */
  duration?: number;
  /** Run together with the previous step instead of after it. */
  withPrevious?: boolean;
};
