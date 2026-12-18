/** How a video being made is described to people: one plain line, a rough amount done and the time left. Never scene or step counts. */
import type { Video } from "./types";

/** `leaves` is how far the sprout has grown (0 to 4). */
type Phase = { line: string; leaves: number; pct: number };

const THINKING = "Working out the explanation";
const PHASES: Record<string, Phase> = {
  understanding: { line: THINKING, leaves: 1, pct: 6 },
  planning: { line: THINKING, leaves: 1, pct: 12 },
  script: { line: THINKING, leaves: 1, pct: 20 },
  voicing: { line: "Recording the narration", leaves: 2, pct: 32 },
  animating: { line: "Drawing the animations", leaves: 3, pct: 45 },
  finalizing: { line: "Putting it all together", leaves: 4, pct: 93 },
};
/** Animating runs from its own start to where finalizing begins, as scenes finish. */
const ANIMATING_SPAN = 45;

/** The plain line for a stage name, for lists that only know the stage. */
export const stageLine = (stage?: string | null) => (PHASES[stage ?? ""] ?? PHASES.planning).line;

export function videoProgress(v: Pick<Video, "status" | "stage" | "scenes" | "startedAt" | "etaSeconds">, now: number) {
  const phase = PHASES[v.stage] ?? PHASES.planning;
  const done = v.scenes.filter((s) => s.status === "done").length;
  const pct = v.stage === "animating" && v.scenes.length ? Math.round(phase.pct + (done / v.scenes.length) * ANIMATING_SPAN) : phase.pct;
  const left = v.etaSeconds - (now - v.startedAt) / 1000;
  // Videos restored from the server have no estimate.
  const known = v.etaSeconds > 0;
  const slow = (known && left <= 0 && v.stage !== "finalizing") || v.scenes.some((s) => s.status === "retrying");
  const time = !known || (slow && left <= 0) ? null : left <= 60 ? "Less than a minute left" : `About ${Math.ceil(left / 60)} min left`;
  return { line: phase.line, leaves: phase.leaves, pct, slow, time };
}

/** One short status for rows and cards, the same wherever a video shows up. */
export function videoStatusLine(v: Pick<Video, "status" | "stage" | "scenes" | "startedAt" | "etaSeconds" | "verificationIssue">, now: number): string {
  if (v.status === "done") return "Ready";
  if (v.status === "failed") return "Didn't finish";
  if (v.status === "paused") return "Paused";
  if (v.stage === "review") return v.verificationIssue ? "Can you check the answer?" : "Script ready to check";
  const { time, slow } = videoProgress(v, now);
  return time ? `Growing · ${time}` : slow ? "Still growing" : "Growing";
}
