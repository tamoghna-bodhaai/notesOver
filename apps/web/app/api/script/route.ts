import { errorResponse } from "@/lib/server/openrouter";
import { generateScript } from "@/lib/server/script";

export const runtime = "nodejs";
export const maxDuration = 120;

/** POST /api/script — {problem, answer?, length, style} → {title, scenes[]} (plan + script stages). */
export async function POST(req: Request) {
  try {
    const { problem, answer, length, style, language, instructions } = await req.json();
    if (typeof problem !== "string" || !problem.trim()) return Response.json({ error: "Missing problem" }, { status: 400 });
    return Response.json(await generateScript(problem, answer, length, style, language, undefined, typeof instructions === "string" ? instructions : undefined));
  } catch (e) {
    return errorResponse(e);
  }
}
