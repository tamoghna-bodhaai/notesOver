import { withUser } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/queue";
import { chatJSON, errorResponse, hasKey, MODELS } from "@/lib/server/openrouter";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM = `You route a student's chat message for an explainer-video app.
The student uploaded material; we extracted numbered problems. Decide which problem(s) to explain and how.
Return JSON: {"pick":number[],"instructions":string,"length":"short"|"medium"|"deep"|null,"style":"intuitive"|"rigorous"|null,"reply":string,"clarify":boolean}
- "pick": 1-based problem numbers the student wants. Match "Q3", "question 3", "the last one", "the integration one", by content. If they want all, list all (max 3). If the message doesn't say and there is exactly one problem, pick it. If there are several and it's unclear, pick [] and set clarify=true.
- "instructions": everything else the student asked for about HOW to explain (focus, skip basics, analogies, level, language tone), rewritten as a short directive for the script writer. "" if nothing.
- "length": only if they asked for it ("quick"/"brief" -> short, "detailed"/"in depth" -> deep), else null.
- "style": "rigorous" if they want every step/proof, "intuitive" if they want the idea/visual, else null.
- "reply": one friendly sentence to the student saying what you'll do (or asking which problem). Sentence case, no exclamation marks.`;

type Out = { pick?: number[]; instructions?: string; length?: string | null; style?: string | null; reply?: string; clarify?: boolean };

/** POST /api/intent — {message, problems: string[]} → which problems to explain and the extra instructions. */
export const POST = withUser(async (req, user) => {
  if (!(await rateLimit(user.id, "intent", 300, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  const message = typeof b.message === "string" ? b.message.slice(0, 2000) : "";
  const problems: string[] = Array.isArray(b.problems) ? b.problems.filter((p: unknown) => typeof p === "string").slice(0, 20) : [];
  if (!hasKey()) return Response.json({ error: "OPENROUTER_API_KEY is not set" }, { status: 503 });
  if (b.mode === "followup") {
    // {mode:"followup", message, previous} → {revision}: is the student changing the last video, or asking something new?
    const previous = typeof b.previous === "string" ? b.previous.slice(0, 1500) : "";
    try {
      const out = await chatJSON<{ revision?: boolean }>(MODELS.parse, [
        { role: "system", content: `A student just got an explainer video for the problem below and sent a new chat message. Return JSON {"revision":boolean}: true if the message asks to change, redo or continue the explanation of that same problem (pace, length, language, depth, style, a step they didn't follow), false if it is a different question or problem.` },
        { role: "user", content: `Previous problem:\n${previous}\n\nNew message:\n${message}` },
      ], { maxTokens: 50 });
      return Response.json({ revision: !!out.revision });
    } catch (e) { return errorResponse(e); }
  }
  try {
    const list = problems.map((p, i) => `${i + 1}. ${p.slice(0, 600)}`).join("\n\n");
    const out = await chatJSON<Out>(MODELS.parse, [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Problems:\n${list || "(none)"}\n\nStudent's message:\n${message || "(no message)"}` },
    ], { maxTokens: 800 });
    const pick = (out.pick ?? []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= problems.length).slice(0, 3);
    return Response.json({
      pick: pick.map((n) => n - 1),
      instructions: String(out.instructions ?? "").slice(0, 1000),
      length: ["short", "medium", "deep"].includes(String(out.length)) ? out.length : null,
      style: ["intuitive", "rigorous"].includes(String(out.style)) ? out.style : null,
      reply: String(out.reply ?? ""),
      clarify: !!out.clarify && !pick.length,
    });
  } catch (e) {
    return errorResponse(e);
  }
});
