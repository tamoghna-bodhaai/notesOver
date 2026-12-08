# @notesover/visual-spec (v0 draft)

The structured description of one lesson visual. It replaces today's free-text `Scene.visual` string.

## Why
- **Instant catalogue topics:** every curriculum concept gets a spec that is rendered once and cached. Picking a topic serves an existing video, so there is no wait.
- **Fast chat tweaks:** the LLM returns a few patch ops (`/scenes/@graph/objects/@line/color → accent`), not a new script.
- **Only changed scenes re-render:** each scene has an animation key (objects, steps, cues, style) and a voice key (narration, language, pace). Wording or language edits re-voice only. Visual edits re-render only the scenes they touch. Reordering re-renders nothing.
- **One format for every renderer:** `renderer` per scene routes to Manim, Manim+RDKit, 3D or SVG-motion. Biology no longer has to go through Manim.

## Shape
`VisualSpec → scenes[] → { renderer, narration, beats[{text, cue[]}], objects[], steps[] }`

Beats are what keep the voice and the animation in sync: each spoken chunk names the steps it starts. Objects are a small closed vocabulary (text, math, axes, plot, circuit, molecule, diagram, …), with `custom` as the escape hatch. See `src/types.ts` and `examples/`.

## How it fits the current pipeline
1. **Planning** emits a `VisualSpec` instead of `{title, visual, narration}`. The problem pipeline keeps its solve-and-verify step and just uses `origin.kind = "problem"`.
2. **The worker** looks up each scene's keys in storage, renders only the misses, then stitches. This extends what `regenerateScene`'s `invalidate` does today.
3. **The Manim stage** gets structured objects and steps instead of prose. That cuts LLM codegen time, and simple scenes can be compiled with templates and no LLM at all.

## Check
`npx tsc --noEmit -p .` and `node --experimental-strip-types examples/edit.test.ts`
