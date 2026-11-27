/** Thin OpenRouter client (OpenAI-compatible chat completions). Server-only: the key never reaches the browser. */
const BASE = "https://openrouter.ai/api/v1";

export const MODELS = {
  parse: process.env.PARSE_MODEL || "google/gemini-2.5-flash",
  plan: process.env.PLAN_MODEL || "google/gemini-2.5-flash",
};

export type Part =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };
export type Msg = { role: "system" | "user" | "assistant"; content: string | Part[] };

export class OpenRouterError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export function hasKey() { return Boolean(process.env.OPENROUTER_API_KEY); }

/** Calls a model and parses a JSON object from its reply. */
export async function chatJSON<T>(model: string, messages: Msg[], opts: { maxTokens?: number; signal?: AbortSignal } = {}): Promise<T> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new OpenRouterError("OPENROUTER_API_KEY is not set", 503);
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    signal: opts.signal ?? AbortSignal.timeout(90_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "notesOver" },
    body: JSON.stringify({ model, messages, response_format: { type: "json_object" }, max_tokens: opts.maxTokens ?? 4000, temperature: 0.4 }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new OpenRouterError(`OpenRouter ${res.status}: ${body.slice(0, 300)}`, res.status === 401 || res.status === 402 ? res.status : 502);
  }
  const data = await res.json();
  const text: string = data?.choices?.[0]?.message?.content ?? "";
  // Some models wrap JSON in ``` fences despite response_format.
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new OpenRouterError("Model returned no JSON");
  try { return JSON.parse(m[0]) as T; } catch { throw new OpenRouterError("Model returned invalid JSON"); }
}

export function errorResponse(e: unknown) {
  const status = e instanceof OpenRouterError ? e.status : 500;
  const message = e instanceof Error ? e.message : "Unknown error";
  console.error("[openrouter]", message);
  return Response.json({ error: message }, { status });
}
