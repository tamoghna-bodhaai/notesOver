/** Thin OpenRouter client (OpenAI-compatible chat completions). Server-only: the key never reaches the browser. */
const BASE = "https://openrouter.ai/api/v1";

export const MODELS = {
  parse: process.env.PARSE_MODEL || "openai/gpt-6-luna",
  plan: process.env.PLAN_MODEL || "openai/gpt-6-luna",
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

/** Calls a model and parses a JSON object from its reply. Retries once if the reply isn't valid JSON (truncation, stray quote). */
export type Usage = { model: string; cost: number; genId?: string; tokensIn?: number; tokensOut?: number };
/** timeoutMs bounds each request even when a cancel signal is passed (a hung request would otherwise stall the job forever). */
type Opts = { maxTokens?: number; signal?: AbortSignal; onUsage?: (u: Usage) => void; timeoutMs?: number };

export async function chatJSON<T>(model: string, messages: Msg[], opts: Opts = {}): Promise<T> {
  try { return await chatJSONOnce<T>(model, messages, opts); }
  catch (e) {
    if (!(e instanceof OpenRouterError) || !/JSON/.test(e.message)) throw e;
    console.warn("[openrouter] retrying after:", e.message);
    return chatJSONOnce<T>(model, messages, opts);
  }
}

async function chatJSONOnce<T>(model: string, messages: Msg[], opts: Opts): Promise<T> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new OpenRouterError("OPENROUTER_API_KEY is not set", 503);
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(opts.timeoutMs ?? 240_000)]) : AbortSignal.timeout(opts.timeoutMs ?? 90_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "notesOver" },
    body: JSON.stringify({ model, messages, response_format: { type: "json_object" }, max_tokens: opts.maxTokens ?? 4000, temperature: 0.4, usage: { include: true } }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new OpenRouterError(`OpenRouter ${res.status}: ${body.slice(0, 300)}`, res.status === 401 || res.status === 402 ? res.status : 502);
  }
  const data = await res.json();
  opts.onUsage?.({ model, cost: Number(data?.usage?.cost ?? 0), genId: data?.id, tokensIn: data?.usage?.prompt_tokens, tokensOut: data?.usage?.completion_tokens });
  const text: string = data?.choices?.[0]?.message?.content ?? "";
  if (data?.choices?.[0]?.finish_reason === "length") throw new OpenRouterError("Model reply was cut off before the JSON finished");
  // Some models wrap JSON in ``` fences despite response_format.
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new OpenRouterError("Model returned no JSON");
  try { return JSON.parse(m[0]) as T; }
  catch (e) { console.error("[openrouter] invalid JSON:", (e as Error).message, "| near:", m[0].slice(Math.max(0, Number(String((e as Error).message).match(/position (\d+)/)?.[1] ?? 0) - 120)).slice(0, 240)); throw new OpenRouterError("Model returned invalid JSON"); }
}

export function errorResponse(e: unknown) {
  const status = e instanceof OpenRouterError ? e.status : 500;
  const message = e instanceof Error ? e.message : "Unknown error";
  console.error("[openrouter]", message);
  return Response.json({ error: message }, { status });
}
