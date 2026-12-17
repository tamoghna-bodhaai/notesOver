import { withTeacher } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/queue";
import { errorResponse } from "@/lib/server/openrouter";
import { generateScript } from "@/lib/server/script";
import { usageLimitExemption } from "@/lib/server/usage";

export const runtime = "nodejs";
export const maxDuration = 120;

/** POST /api/script — {problem, answer?, length, style} → {title, scenes[]} (plan + script stages). */
export const POST = withTeacher(async (req, user) => {
  if (!usageLimitExemption(user.platformRole) && !(await rateLimit(user.id, "script", 30, 3600))) return Response.json({ error: "Too many requests this hour. Try again later." }, { status: 429 });
  try {
    const { problem, answer, solution, length, style, language, instructions, examples } = await req.json();
    if (typeof problem !== "string" || !problem.trim()) return Response.json({ error: "Missing problem" }, { status: 400 });
    return Response.json(await generateScript(problem, answer, length, style, language, undefined, typeof instructions === "string" ? instructions : undefined, false, typeof solution === "string" ? solution : undefined, undefined, undefined, undefined, { examples: examples === true }));
  } catch (e) {
    return errorResponse(e);
  }
});
