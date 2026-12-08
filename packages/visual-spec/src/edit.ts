import type { SceneSpec, VisualSpec } from "./types.ts";

/**
 * A chat tweak becomes a list of JSON-Patch-style ops (RFC 6902 subset) produced by the LLM
 * against the current spec. Paths address scenes by id, not index: /scenes/@<id>/narration.
 */
export type SpecOp =
  | { op: "replace" | "add"; path: string; value: unknown }
  | { op: "remove"; path: string }
  | { op: "move"; from: string; path: string };

export type EditResult = { spec: VisualSpec; changedScenes: string[]; narrationOnly: string[] };

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

/** FNV-1a; good enough for a cache key, no crypto dependency so it runs in browser and worker alike. */
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Cache key for a scene's animation (excludes narration, so re-voicing reuses the render). */
export function animationKey(scene: SceneSpec, spec: Pick<VisualSpec, "style">): string {
  const { narration: _n, beats, title: _t, ...visual } = scene;
  return fnv(stable({ v: 0, visual, cues: beats?.map((b) => b.cue ?? []), style: spec.style }));
}

/** Cache key for a scene's audio. */
export function voiceKey(scene: SceneSpec, spec: Pick<VisualSpec, "audience">): string {
  return fnv(stable({ v: 0, n: scene.narration, b: scene.beats?.map((b) => b.text), lang: spec.audience.language, pace: spec.audience.pace }));
}

function resolve(spec: VisualSpec, path: string): { parent: any; key: string | number } {
  const parts = path.split("/").slice(1).map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  let node: any = spec;
  for (let i = 0; i < parts.length - 1; i++) node = step(node, parts[i]);
  const last = parts[parts.length - 1];
  if (Array.isArray(node)) return { parent: node, key: last === "-" ? node.length : last.startsWith("@") ? indexOf(node, last.slice(1)) : Number(last) };
  return { parent: node, key: last };
}
function indexOf(arr: { id?: string }[], id: string) {
  const i = arr.findIndex((x) => x?.id === id);
  if (i < 0) throw new Error(`No item with id "${id}"`);
  return i;
}
function step(node: any, part: string) {
  const next = Array.isArray(node) && part.startsWith("@") ? node[indexOf(node, part.slice(1))] : node?.[Array.isArray(node) ? Number(part) : part];
  if (next === undefined) throw new Error(`Path segment "${part}" not found`);
  return next;
}

export function applyOps(spec: VisualSpec, ops: SpecOp[]): EditResult {
  const out = structuredClone(spec);
  for (const o of ops) {
    if (o.op === "move") {
      const src = resolve(out, o.from);
      const [v] = Array.isArray(src.parent) ? src.parent.splice(src.key as number, 1) : [src.parent[src.key]];
      if (!Array.isArray(src.parent)) delete src.parent[src.key];
      insert(resolve(out, o.path), v, "add");
    } else if (o.op === "remove") {
      const t = resolve(out, o.path);
      Array.isArray(t.parent) ? t.parent.splice(t.key as number, 1) : delete t.parent[t.key];
    } else insert(resolve(out, o.path), structuredClone(o.value), o.op);
  }
  const before = new Map(spec.scenes.map((s) => [s.id, s]));
  const changedScenes: string[] = [], narrationOnly: string[] = [];
  for (const s of out.scenes) {
    const b = before.get(s.id);
    if (!b || animationKey(b, spec) !== animationKey(s, out)) changedScenes.push(s.id);
    else if (voiceKey(b, spec) !== voiceKey(s, out)) narrationOnly.push(s.id);
  }
  return { spec: out, changedScenes, narrationOnly };
}
function insert(t: { parent: any; key: string | number }, v: unknown, op: "add" | "replace") {
  if (Array.isArray(t.parent) && op === "add") t.parent.splice(t.key as number, 0, v);
  else t.parent[t.key] = v;
}
