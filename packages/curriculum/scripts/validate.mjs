#!/usr/bin/env node
// Validates the curriculum data: syllabus shape, concept references, prerequisite graph, coverage.
// Usage: node packages/curriculum/scripts/validate.mjs [--report]
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [], warnings = [];
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".json") ? [join(d, e.name)] : []));

// --- syllabus
const boards = read(join(root, "boards.json"));
const chapters = new Map(); // ref -> {file, discipline, assessment}
for (const f of walk(join(root, "syllabus"))) {
  const s = read(f), rel = f.slice(root.length + 1);
  for (const k of ["board", "grade", "stage", "subject", "session", "status", "source", "units"]) if (!(k in s)) errors.push(`${rel}: missing ${k}`);
  if (!boards.boards.some((b) => b.id === s.board)) errors.push(`${rel}: unknown board ${s.board}`);
  const ids = new Set();
  for (const u of s.units ?? []) for (const c of u.chapters ?? []) {
    if (ids.has(c.id)) errors.push(`${rel}: duplicate chapter id ${c.id}`);
    ids.add(c.id);
    if (!c.topics?.length) errors.push(`${rel}: chapter ${c.id} has no topics`);
    chapters.set(`${s.board}/${String(s.grade).padStart(2, "0")}/${s.subject}#${c.id}`, { discipline: c.discipline ?? s.subject, assessment: c.assessment, used: 0 });
  }
}

// --- concepts
const concepts = new Map();
const cdir = join(root, "concepts");
const visualTypes = read(join(root, "visual-types.json")).types;
for (const f of existsSync(cdir) ? walk(cdir) : []) {
  const file = read(f);
  for (const c of file.concepts) {
    if (concepts.has(c.id)) errors.push(`concept ${c.id}: duplicate id (also in ${concepts.get(c.id).file})`);
    concepts.set(c.id, { ...c, file: f.slice(root.length + 1) });
    if (!visualTypes[c.visual]) errors.push(`concept ${c.id}: unknown visual type ${c.visual}`);
    else if (visualTypes[c.visual].renderer !== c.renderer) errors.push(`concept ${c.id}: renderer ${c.renderer} does not match visual type ${c.visual}`);
    if (!c.appearsIn.length) errors.push(`concept ${c.id}: appears in no chapter`);
    for (const r of c.appearsIn) {
      const ch = chapters.get(r);
      if (!ch) errors.push(`concept ${c.id}: unknown chapter ${r}`);
      else ch.used++;
    }
  }
}
for (const c of concepts.values()) {
  for (const p of c.prerequisites) {
    const pc = concepts.get(p);
    if (!pc) errors.push(`concept ${c.id}: unknown prerequisite ${p}`);
    else if (pc.firstGrade > c.firstGrade) warnings.push(`concept ${c.id} (grade ${c.firstGrade}) depends on ${p} (grade ${pc.firstGrade})`);
  }
  const grades = c.appearsIn.map((r) => +r.split("/")[1]);
  if (grades.length && Math.min(...grades) !== c.firstGrade) warnings.push(`concept ${c.id}: firstGrade ${c.firstGrade} but earliest chapter is grade ${Math.min(...grades)}`);
}
// cycle check (iterative DFS)
const state = new Map();
for (const start of concepts.keys()) {
  if (state.get(start)) continue;
  const stack = [[start, 0]], path = [];
  while (stack.length) {
    const [id, i] = stack[stack.length - 1];
    if (i === 0) { state.set(id, 1); path.push(id); }
    const pre = concepts.get(id)?.prerequisites ?? [];
    if (i < pre.length) {
      stack[stack.length - 1][1]++;
      const n = pre[i];
      if (state.get(n) === 1) errors.push(`prerequisite cycle: ${[...path.slice(path.indexOf(n)), n].join(" -> ")}`);
      else if (!state.get(n) && concepts.has(n)) stack.push([n, 0]);
    } else { state.set(id, 2); path.pop(); stack.pop(); }
  }
}
for (const [r, ch] of chapters) if (!ch.used) errors.push(`chapter ${r} is covered by no concept`);

// --- report
if (process.argv.includes("--report")) {
  const by = (f) => [...concepts.values()].reduce((m, c) => ((m[f(c)] = (m[f(c)] ?? 0) + 1), m), {});
  console.log("chapters:", chapters.size, " concepts:", concepts.size);
  console.log("by subject:", by((c) => c.subject));
  console.log("by renderer:", by((c) => c.renderer));
  console.log("by first grade:", by((c) => c.firstGrade));
  const shared = [...concepts.values()].filter((c) => new Set(c.appearsIn.map((r) => r.split("/")[0])).size > 1).length;
  console.log(`shared across boards: ${shared}/${concepts.size}`);
}
for (const w of warnings) console.warn("warn:", w);
for (const e of errors) console.error("error:", e);
console.log(`${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
