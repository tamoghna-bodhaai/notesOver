import type { ExplainMode } from "./types";

/** What a message is about, and whether it asks for a text reply or a video. */
export type Route = {
  about: "current" | "listed" | "new" | "off_topic";
  want: "text" | "video" | "auto";
  /** 0-based problem indexes, only when about is "listed". */
  pick: number[];
};

/**
 * answer: reply in text. propose: offer a video to adjust first. switch: make the video of another listed problem.
 * extract: read the new question or files, then let the user pick what to explain. redirect: not a study request.
 */
export type Action = "answer" | "propose" | "switch" | "extract" | "redirect";

/** The request decides; the mode only settles messages that don't say what they want. */
export function resolveAction(route: Route, mode: ExplainMode, hasFiles = false): Action {
  const about = hasFiles ? "new" : route.about;
  if (about === "off_topic") return "redirect";
  if (route.want === "text") return "answer";
  if (route.want === "video") return about === "new" ? "extract" : "propose";
  if (mode === "chat" || about === "current") return "answer";
  return about === "listed" ? "switch" : "extract";
}

const REVISION = /\b(?:shorter|longer|slower|faster|simpler|easier|harder|deeper|differently|redo|again|explain more|go slow|slow paced|more detail(?:ed)?|every step|step by step|(?:in|into) (?:hindi|hinglish|bengali|bangla|gujarati|gujrati|marathi|english))\b/i;
const VIDEO = /\b(?:video|animate|animation|clip)\b/i;
const TEXT = /\b(?:in (?:text|writing|words)|just (?:tell|answer)|text only|no video|without (?:a )?video|don'?t (?:make|create) (?:a |any )?video)\b/i;

/** Question numbers named in a message ("Q3", "question 5"), as 0-based indexes into a list of n. */
export function namedProblems(text: string, n: number): number[] {
  const nums = [...text.toLowerCase().matchAll(/(?:\bq|question|problem|ques|#|\bno\.?)\s*(\d{1,2})/g)].map((m) => Number(m[1]) - 1);
  return [...new Set(nums.filter((i) => i >= 0 && i < n))].slice(0, 3);
}

/** Keyword routing for when /api/intent can't be reached. */
export function localRoute(text: string, mode: ExplainMode, problems: number, hasVideo: boolean): Route {
  const pick = namedProblems(text, problems);
  const revising = hasVideo && mode === "video" && REVISION.test(text) && !/\?\s*$/.test(text);
  const want = TEXT.test(text) ? "text" : (VIDEO.test(text) && /\b(?:make|create|generate|want|need|turn|show|give|redo|change)\b/i.test(text)) || revising ? "video" : "auto";
  if (pick.length) return { about: "listed", want, pick };
  return { about: problems || hasVideo ? "current" : "new", want, pick: [] };
}

/** Check a model's routing reply. `pick` arrives 1-based. Returns null when it's unusable. */
export function parseRoute(raw: unknown, problems: number): Route | null {
  const r = (raw ?? {}) as { about?: unknown; want?: unknown; pick?: unknown };
  if (!["current", "listed", "new", "off_topic"].includes(String(r.about))) return null;
  const want = ["text", "video"].includes(String(r.want)) ? (r.want as "text" | "video") : "auto";
  const pick = (Array.isArray(r.pick) ? r.pick : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= problems).slice(0, 3).map((n) => n - 1);
  if (r.about === "listed" && !pick.length) return { about: "current", want, pick: [] };
  return { about: r.about as Route["about"], want, pick: r.about === "listed" ? pick : [] };
}
