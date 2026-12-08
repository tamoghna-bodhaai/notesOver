import { LessonError } from "./lessons";

/** Map lesson errors to JSON responses; anything else is a 500 with its message. */
export async function handle(fn: () => Promise<unknown>, okStatus = 200): Promise<Response> {
  try {
    const out = await fn();
    return Response.json(out ?? { ok: true }, { status: okStatus });
  } catch (e) {
    if (e instanceof LessonError) return Response.json({ error: e.message }, { status: e.status });
    console.error("[lessons]", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
