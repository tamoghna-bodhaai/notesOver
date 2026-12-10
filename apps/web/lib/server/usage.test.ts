import assert from "node:assert/strict";
import { test } from "node:test";
import { usageLimitExemption } from "./usage";

const production = { NODE_ENV: "production", AUTH_MODE: "session" } as const;
const development = { NODE_ENV: "development", AUTH_MODE: "session" } as const;

test("platform admins are exempt on deployed servers", () => {
  assert.equal(usageLimitExemption("admin", production), "platform-admin");
  assert.equal(usageLimitExemption(null, production), null);
});

test("local test sign-in and demo mode are exempt only outside production", () => {
  assert.equal(usageLimitExemption(null, { ...development, DEV_LOGIN: "1" }), "local-testing");
  assert.equal(usageLimitExemption(null, { ...development, AUTH_MODE: "demo" }), "local-testing");
  assert.equal(usageLimitExemption(null, development), null);
  assert.equal(usageLimitExemption(null, { ...production, DEV_LOGIN: "1" }), null);
  assert.equal(usageLimitExemption(null, { ...production, AUTH_MODE: "demo" }), null);
});
