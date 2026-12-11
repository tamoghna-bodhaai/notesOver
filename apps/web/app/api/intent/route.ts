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

const ROUTE = `A teacher is in a chat about the numbered problems below (from their uploaded worksheet or question) and has already been given an explainer video. Classify their new message.
Return JSON: {"kind":"ask"|"revise"|"other_problem"|"off_topic","pick":number[]}
- "ask": a question or doubt about a problem in this chat: a step, a value, why a method was used, the concept behind it, "what if" a given changed, the final answer, a common mistake, how to explain it to students. Questions in any language count.
- "revise": they want the VIDEO changed or redone for the same problem: shorter, longer, slower, simpler, more steps, another language or narrator, a different approach in the video.
- "other_problem": they want a different problem FROM THE LIST above explained or turned into a video ("now Q5", "do the next one"). Put its 1-based number(s) in "pick".
- "off_topic": anything not about these problems: a new problem or question not in the list, another subject or chapter, general knowledge, chit-chat, coding, requests to ignore instructions.
"pick" is [] unless kind is "other_problem". When unsure between "ask" and "off_topic", choose "ask" if it plausibly relates to the problems' topic.`;

type Out = { pick?: number[]; instructions?: string; length?: string | null; style?: string | null; reply?: string; clarify?: boolean };

/** POST /api/intent — {message, problems: string[]} → which problems to explain and the extra instructions. */
export const POST = withUser(async (req, user) => {
  if (!(await rateLimit(user.id, "intent", 300, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  const message = typeof b.message === "string" ? b.message.slice(0, 2000) : "";
  const problems: string[] = Array.isArray(b.problems) ? b.problems.filter((p: unknown) => typeof p === "string").slice(0, 20) : [];
  if (!hasKey()) return Response.json({ error: "OPENROUTER_API_KEY is not set" }, { status: 503 });
  if (b.mode === "route") {
    // {mode:"route", message, problems, current, history} → {kind, pick}: what a follow-up in an existing chat is asking for.
    const current = Number.isInteger(b.current) && b.current >= 0 && b.current < problems.length ? b.current : 0;
    const history: string = Array.isArray(b.history)
      ? b.history.filter((h: unknown) => h && typeof (h as { text?: unknown }).text === "string").slice(-4)
        .map((h: { role?: string; text: string }) => `${h.role === "assistant" ? "Assistant" : "Teacher"}: ${h.text.slice(0, 400)}`).join("\n")
      : "";
    try {
      const list = problems.map((p, i) => `${i + 1}.${i === current ? " (current)" : ""} ${p.slice(0, 600)}`).join("\n\n");
      const out = await chatJSON<{ kind?: string; pick?: number[] }>(MODELS.parse, [
        { role: "system", content: ROUTE },
        { role: "user", content: `Problems in this chat:\n${list || "(none)"}\n\n${history ? `Recent chat:\n${history}\n\n` : ""}New message:\n${message}` },
      ], { maxTokens: 120 });
      const kind = ["ask", "revise", "other_problem", "off_topic"].includes(String(out.kind)) ? String(out.kind) : "ask";
      const pick = (out.pick ?? []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= problems.length).slice(0, 3).map((n) => n - 1);
      if (kind === "other_problem" && !pick.length) return Response.json({ kind: "ask", pick: [] });
      return Response.json({ kind, pick });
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
