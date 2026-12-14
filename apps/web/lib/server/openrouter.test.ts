import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { openRouterPost, OpenRouterError, setBudgetPatience } from "./openrouter";

process.env.OPENROUTER_API_KEY = "test";
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; setBudgetPatience(20_000); });

const refuse = (reason: string) => new Response(JSON.stringify({ error: { code: 402, metadata: { reason } } }), { status: 402, headers: { "Retry-After": "1" } });
function replies(...list: (() => Response)[]) {
  let calls = 0;
  globalThis.fetch = (async () => list[Math.min(calls++, list.length - 1)]()) as typeof fetch;
  return () => calls;
}
const post = (signal?: AbortSignal) => openRouterPost("/chat/completions", {}, { timeoutMs: 5000, signal });

test("a full in-flight budget is waited out", async () => {
  const calls = replies(() => refuse("in_flight_budget_exhausted"), () => new Response("{}"));
  assert.equal((await post()).status, 200);
  assert.equal(calls(), 2);
});

test("an empty account fails at once, without the provider's JSON", async () => {
  const calls = replies(() => refuse("weight_exceeds_budget"));
  await assert.rejects(post(), (e: OpenRouterError) => e.status === 402 && !e.message.includes("{"));
  assert.equal(calls(), 1);
});

test("waiting for budget is bounded", async () => {
  setBudgetPatience(500);
  replies(() => refuse("in_flight_budget_exhausted"));
  await assert.rejects(post(), (e: OpenRouterError) => e.status === 503);
});

test("cancelling stops the wait", async () => {
  replies(() => refuse("in_flight_budget_exhausted"));
  await assert.rejects(post(AbortSignal.timeout(200)), { name: "TimeoutError" });
});
