import { PRESETS, presetById } from "./presets";
import type { SendOpts, VideoProposal } from "./types";

/** The API and the script writer both cut instructions here. A full proposal (400 + 5 × 115 plus bullets) fits. */
export const MAX_INSTRUCTIONS = 1000;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** What /api/chat/propose returns: the proposal without client-side ids and status. */
export type ProposalDraft = Omit<VideoProposal, "status" | "problemId" | "baseVideoId"> & { problemIndex: number | null };

/** Clamp a model's proposal to what the video pipeline really supports. Throws when there is nothing to make a video of. */
export function parseProposal(raw: unknown, problems: number, defaults: Pick<SendOpts, "length" | "style" | "narrator" | "examples">): ProposalDraft {
  const r = (raw ?? {}) as Record<string, unknown>;
  const n = Number(r.problem);
  const problemIndex = Number.isInteger(n) && n >= 1 && n <= problems ? n - 1 : null;
  const problemText = text(r.problemText, 4000);
  if (problemIndex === null && !problemText) throw new Error("I couldn't tell what the video should explain. Say which question or idea you want.");
  const seen = new Set<string>();
  const suggestions = (Array.isArray(r.suggestions) ? r.suggestions : []).flatMap((s: Record<string, unknown>) => {
    const label = text(s?.label, 60), instruction = text(s?.instruction, 115);
    if (!label || !instruction || seen.has(label.toLowerCase())) return [];
    seen.add(label.toLowerCase());
    return [{ id: `s${seen.size}`, label, instruction, on: s.on === true }];
  }).slice(0, 5);
  // Keep the chosen narrator unless another language was asked for.
  const current = presetById(defaults.narrator);
  const asked = PRESETS.find((p) => p.language === r.language && p.gender === (current?.gender ?? "female")) ?? PRESETS.find((p) => p.language === r.language);
  const narrator = asked && asked.language !== current?.language ? asked.id : defaults.narrator;
  return {
    title: text(r.title, 80) || "New video",
    summary: text(r.summary, 300) || "Here's the video I'd make. Adjust anything before you create it.",
    problemIndex,
    problemText: problemIndex === null ? problemText : undefined,
    instructions: text(r.instructions, 400),
    suggestions,
    length: r.length === "short" || r.length === "medium" || r.length === "deep" ? r.length : defaults.length,
    style: r.style === "intuitive" || r.style === "rigorous" || r.style === "eli5" ? r.style : defaults.style,
    examples: typeof r.examples === "boolean" ? r.examples : defaults.examples ?? false,
    narrator,
  };
}

/** The directive sent to the script writer: the request plus every suggestion left on. */
export function proposalInstructions(p: Pick<VideoProposal, "instructions" | "suggestions">): string {
  let out = p.instructions;
  for (const s of p.suggestions) {
    if (!s.on) continue;
    const next = out ? `${out}\n- ${s.instruction}` : `- ${s.instruction}`;
    if (next.length > MAX_INSTRUCTIONS) break;
    out = next;
  }
  return out;
}
