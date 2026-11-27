import { chatJSON, errorResponse, MODELS } from "@/lib/server/openrouter";

export const runtime = "nodejs";
export const maxDuration = 120;

const SCENES = { short: 4, medium: 6, deep: 7 } as const;

const SYSTEM = `You are the writer for an explainer-video studio in the style of 3Blue1Brown.
Given a problem, plan a short animated video and write its narration.
Return JSON: {"title":string,"scenes":[{"title":string,"visual":string,"narration":string}]}
- "title": a curious, specific video title (max 60 chars, no LaTeX).
- Exactly N scenes. Arc: hook question -> intuition -> visual picture -> key insight -> careful working -> check -> why it matters.
- "title" per scene: 2-4 words.
- "visual": one sentence describing the Manim animation (graph, geometry, vector field, number line, equation morph, simulation...).
- "narration": spoken words only, 2-4 sentences, conversational, curious, second person; use ellipses for pauses. Say math aloud in words ("x squared"), no LaTeX or symbols.
- Never invent a different answer than the one given, if one is given.`;

type Out = { title: string; scenes: { title: string; visual?: string; narration: string }[] };

/** POST /api/script — {problem, answer?, length, style} → {title, scenes[]} (plan + script stages). */
export async function POST(req: Request) {
  try {
    const { problem, answer, length, style } = await req.json();
    if (typeof problem !== "string" || !problem.trim()) return Response.json({ error: "Missing problem" }, { status: 400 });
    const n = SCENES[length as keyof typeof SCENES] ?? 6;
    const tone = style === "rigorous" ? "Rigorous: state assumptions and show each algebraic step." : "Intuitive: prioritise pictures and the 'aha', keep algebra light.";
    const user = `N = ${n}\nStyle: ${tone}\n\nProblem:\n${problem.slice(0, 8000)}${answer ? `\n\nGiven answer: ${answer}` : ""}`;

    const out = await chatJSON<Out>(MODELS.plan, [{ role: "system", content: SYSTEM }, { role: "user", content: user }], { maxTokens: 4000 });
    const scenes = (out.scenes ?? []).filter((s) => s?.narration).slice(0, n).map((s, idx) => {
      const words = s.narration.trim().split(/\s+/).length;
      return { idx, title: String(s.title || `Scene ${idx + 1}`), visual: s.visual ?? "", narration: s.narration.trim(), duration: Math.max(5, Math.round(words / 2.5)) };
    });
    if (!scenes.length) throw new Error("Model returned no scenes");
    return Response.json({ title: String(out.title || "").slice(0, 80), scenes });
  } catch (e) {
    return errorResponse(e);
  }
}
