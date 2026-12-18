import { asksForExample, readStep, rowsAt, type BoardStep } from "./tutorBoard";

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

  constructor(private port: Pick<MessagePort, "postMessage">, private reveal: (cue: Cue) => void) {}

  learnerQuestion(text: string) {
    this.newExample = asksForExample(text);
  }

  draw(call: { id?: string; name?: string; args?: Record<string, unknown> }) {
    if (this.held.length) return { error: "Explain the previous drawing aloud first, then call this tool again." };
    const drawing = readStep({ ...call.args, kind: call.name });
    if (!drawing) return { error: "Invalid drawing. Check KaTeX, label lengths, increasing x values and paired branches." };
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
    this.more = call.args?.more === true;
    this.visualStep = drawing.kind === "show_math" ? 0 : drawing.kind === "focus_step" ? drawing.step : planned.length+1;
    if (!this.more) this.continuations = 0;
    const instruction = drawing.kind !== "show_math" ? undefined : this.more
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
    if (this.visualStep) return `(Board cue: advance the same diagram using focus_step on step ${this.visualStep}. Explain the change aloud. Finish with more=false.)`;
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
