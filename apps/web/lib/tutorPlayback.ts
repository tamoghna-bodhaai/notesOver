import { asksForExample, readStep, stepProblem, rowsAt, type BoardStep } from "./tutorBoard";
import { diagramStrokes, needsTemplate } from "./tutorDiagrams";
import { repairSketch, sketchProblem } from "./tutorSketch";

const RETRY = "Call the tool again now, before speaking. Do not mention this to the learner.";

type Cue = { id?: string; drawing: BoardStep } | { transcript: string };

// Model events can arrive seconds before playback. Hold drawings for the first
// following audio packet, then let the worklet release them at that PCM boundary.
export class TutorPlayback {
  private pending = new Map<number, Cue>();
  private held: number[] = [];
  private visible: BoardStep[] = [];
  private serial = 0;
  private more = false;
  private visualStep = 0;
  private newExample = false;
  private continuations = 0;
  private sketchErrors = 0;
  private diagrams = new Map<number, object>();

  constructor(private port: Pick<MessagePort, "postMessage">, private reveal: (cue: Cue) => void) {}

  learnerQuestion(text: string) {
    this.newExample = asksForExample(text);
  }

  draw(call: { id?: string; name?: string; args?: Record<string, unknown> }) {
    if (this.held.length) return { error: "The previous drawing is ready and appears when you speak. Explain it aloud now, then call this tool again for the next one." };
    const { diagram: asked, ...args } = call.args ?? {};
    // focus_step only names what changes (a stage, an angle); the rest comes from the diagram already on that step.
    const diagram = asked && call.name === "focus_step" ? { ...this.diagrams.get(Number(args.step)), ...asked } : asked;
    let sketchLost = false, unfinished = false, shows = "";
    if (diagram !== undefined || args.sketch !== undefined) {
      if (diagram === undefined) args.sketch = repairSketch(args.sketch, call.name !== "focus_step");
      const computed = diagram === undefined ? undefined : diagramStrokes(diagram);
      const words = [args.note, args.caption, args.setup, args.outcomes].flat().filter(s => typeof s === "string").join(" ");
      const problem = computed ? ("error" in computed ? computed.error : undefined)
        : needsTemplate(words) ? "Ray diagrams must use diagram (refraction, apparent_depth or bent_pencil), not a freehand sketch. If none fits, leave the sketch out."
        : sketchProblem(args.sketch);
      // Never drop a picture silently: the tutor would go on to describe it. Two chances to correct it, then words only.
      if (problem && ++this.sketchErrors < 3) return { error: `Nothing was drawn. ${problem} ${RETRY}` };
      if (problem) { delete args.sketch; sketchLost = true; }
      else if (computed && "strokes" in computed) {
        args.sketch = computed.strokes;
        unfinished = computed.stage < computed.stages;
        shows = `Diagram stage ${computed.stage} of ${computed.stages} is on the board. Describe only what this stage shows.`;
        delete args.focus; // stroke numbers of a computed diagram are unknown to the tutor
      }
    }
    const drawing = readStep({ ...args, kind: call.name });
    if (!drawing) return { error: `Nothing was drawn. ${stepProblem({ ...args, kind: call.name })} ${RETRY}` };
    if (this.newExample) {
      if (drawing.kind === "focus_step") return { error: "Use show_example to illustrate the new scenario." };
      drawing.fresh = true;
    }
    const planned = [...this.visible];
    for (const item of this.pending.values()) if ("drawing" in item) planned.push(item.drawing);
    if (planned.length >= 80) return { error: "Board full. Continue aloud." };
    if (drawing.kind === "focus_step") {
      const { rows } = rowsAt([...planned, drawing]);
      const target = rows.find(r => r.step === drawing.step);
      if (target?.changedAt !== planned.length + 1)
        return { error: "Choose a visible step, valid one-based focus and matching sketch or graph sample count." };
    }
    this.newExample = false;
    this.sketchErrors = 0;
    // Stopping at an early stage would leave half a diagram, so ask for the rest unless the tutor said it is done.
    this.more = (args.more === true || unfinished && args.more === undefined) && !(sketchLost && drawing.kind !== "show_math");
    this.visualStep = drawing.kind === "show_math" ? 0 : drawing.kind === "focus_step" ? drawing.step : planned.length+1;
    if (args.sketch && diagram) this.diagrams.set(this.visualStep, diagram);
    else if (drawing.kind !== "focus_step") this.diagrams.delete(planned.length + 1);
    if (!this.more) this.continuations = 0;
    const instruction = sketchLost ? "The text is on the board but the picture could NOT be drawn. Explain in words. Do not refer to a picture, and do not say that one is missing or failed." : drawing.kind !== "show_math" ? shows || undefined : this.more
      ? "Say this relation or substitution aloud, including the actual values and why they apply. Wait for the next board cue."
      : "Say the final result aloud now, including the number and units if applicable. Then check understanding.";
    this.pending.set(++this.serial, { id: call.id, drawing });
    this.held.push(this.serial);
    return { ok: true, instruction, step: drawing.kind === "focus_step" ? drawing.step : planned.length + 1 };
  }

  // Gemini may end a tool-only turn before it starts explaining the drawing.
  // Only request another line after the associated audio has actually arrived.
  endTurn() {
    if (this.held.length || !this.more || this.continuations >= 5) return;
    this.more = false;
    this.continuations++;
    if (this.visualStep) return `(Board cue: advance the same diagram using focus_step on step ${this.visualStep}${this.diagrams.has(this.visualStep) ? " with the next diagram stage" : ""}. Explain the change aloud. Use more=false on the last one.)`;
    return "(Board cue: continue the same calculation. Call show_math for the next line now, then explain that line aloud. Finish the requested result before checking understanding.)";
  }

  private release() {
    for (const cue of this.held) this.port.postMessage({ cue });
    this.held = [];
  }

  audio(samples: Float32Array<ArrayBuffer>) {
    this.release();
    this.port.postMessage(samples, [samples.buffer]);
  }

  transcript(transcript: string) {
    this.pending.set(++this.serial, { transcript });
    // Keep text behind the drawing even if transcription precedes its audio.
    if (this.held.length) this.held.push(this.serial);
    else this.port.postMessage({ cue: this.serial });
  }

  played(key: number) {
    const cue = this.pending.get(key);
    if (!cue) return;
    this.pending.delete(key);
    if ("drawing" in cue) this.visible.push(cue.drawing);
    this.reveal(cue);
  }

  interrupt() {
    this.held = [];
    this.more = false;
    this.continuations = 0;
    this.pending.clear();
    this.port.postMessage("flush");
  }

  cancelled(ids: string[]) {
    for (const cue of this.pending.values())
      if ("id" in cue && cue.id && ids.includes(cue.id)) { this.interrupt(); return; }
  }
}
