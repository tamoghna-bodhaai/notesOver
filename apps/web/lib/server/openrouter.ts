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

/**
 * How long a request waits when OpenRouter's in-flight budget is full. Someone is watching a web request, so it
 * gives up soon; the worker raises this at startup.
 */
let budgetPatienceMs = 20_000;
export function setBudgetPatience(ms: number) { budgetPatienceMs = ms; }

/** New requests from this process hold until then, so one refusal pauses them all. */
let budgetPausedUntil = 0;

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason);
  const stop = () => { clearTimeout(timer); reject(signal!.reason); };
  const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
  signal?.addEventListener("abort", stop, { once: true });
});

/**
 * POST to OpenRouter. The account's running requests share one spending budget; when it is full OpenRouter answers
 * 402 in_flight_budget_exhausted, which is temporary, so wait for Retry-After and try again. timeoutMs bounds each
 * try. Errors carry a message fit for teachers; the provider's reply goes to the log.
 */
export async function openRouterPost(path: string, body: unknown, opts: { signal?: AbortSignal; timeoutMs: number }): Promise<Response> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new OpenRouterError("OPENROUTER_API_KEY is not set", 503);
  const payload = JSON.stringify(body);
  const deadline = Date.now() + budgetPatienceMs;
  for (let waits = 0; ; waits++) {
    const hold = Math.min(budgetPausedUntil, deadline) - Date.now();
    if (hold > 0) await sleep(hold + Math.random() * 1000, opts.signal);
    const timeout = AbortSignal.timeout(opts.timeoutMs);
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "xplAIn" },
      body: payload,
    });
    if (res.ok) return res;
    const text = await res.text().catch(() => "");
    let reason: unknown;
    try { reason = JSON.parse(text)?.error?.metadata?.reason; } catch { /* not JSON */ }
    if (res.status === 402 && reason === "in_flight_budget_exhausted") {
      const after = Number(res.headers.get("retry-after"));
      const wait = after > 0 ? Math.min(after, 120) * 1000 : Math.min(5_000 * 2 ** waits, 60_000);
      budgetPausedUntil = Math.max(budgetPausedUntil, Date.now() + wait);
      if (Date.now() + wait <= deadline) { console.warn(`[openrouter] in-flight budget is full; retrying in ${wait / 1000}s`); continue; }
      throw new OpenRouterError("Too many videos are being made right now. Try again in a few minutes.", 503);
    }
    console.error(`[openrouter] ${path} ${res.status}: ${text.slice(0, 1000)}`);
    if (res.status === 402) throw new OpenRouterError("The AI service is out of credits. Try again once credits are added.", 402);
    throw new OpenRouterError(`The AI service didn't respond properly (error ${res.status}). Try again.`, res.status === 401 ? 401 : 502);
  }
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
  const res = await openRouterPost("/chat/completions",
    { model, messages, response_format: { type: "json_object" }, max_tokens: opts.maxTokens ?? 4000, temperature: 0.4, usage: { include: true } },
    { signal: opts.signal, timeoutMs: opts.timeoutMs ?? (opts.signal ? 240_000 : 90_000) });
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

/** Model for chat answers in quick-explanation threads. */
export const CHAT_MODEL = process.env.CHAT_MODEL || MODELS.parse;

/** Streams a plain-text reply as UTF-8 text deltas (OpenRouter SSE parsed server-side). onUsage fires once from the final chunk. */
export async function chatStream(model: string, messages: Msg[], opts: Opts & { temperature?: number } = {}): Promise<ReadableStream<Uint8Array>> {
  const res = await openRouterPost("/chat/completions",
    { model, messages, stream: true, max_tokens: opts.maxTokens ?? 1200, temperature: opts.temperature ?? 0.3, usage: { include: true } },
    { signal: opts.signal, timeoutMs: opts.timeoutMs ?? 120_000 });
  if (!res.body) throw new OpenRouterError("The AI service sent an empty reply. Try again.");
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let buf = "";
  let genId: string | undefined;
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      for (;;) {
        const nl = buf.indexOf("\n");
        if (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue; // comments (": OPENROUTER PROCESSING") and blanks
          const data = line.slice(5).trim();
          if (data === "[DONE]") { ctrl.close(); return; }
          try {
            const j = JSON.parse(data);
            genId ??= j.id;
            if (j.error) { ctrl.error(new OpenRouterError(String(j.error.message ?? "Model error"))); return; }
            if (j.usage) opts.onUsage?.({ model, cost: Number(j.usage.cost ?? 0), genId, tokensIn: j.usage.prompt_tokens, tokensOut: j.usage.completion_tokens });
            const delta: string = j.choices?.[0]?.delta?.content ?? "";
            if (delta) { ctrl.enqueue(enc.encode(delta)); return; }
          } catch { /* partial or non-JSON line */ }
          continue;
        }
        const { done, value } = await reader.read();
        if (done) { ctrl.close(); return; }
        buf += dec.decode(value, { stream: true });
      }
    },
    cancel() { void reader.cancel(); },
  });
}

export function errorResponse(e: unknown) {
  const status = e instanceof OpenRouterError ? e.status : 500;
  const message = e instanceof Error ? e.message : "Unknown error";
  console.error("[openrouter]", message);
  return Response.json({ error: message }, { status });
}
