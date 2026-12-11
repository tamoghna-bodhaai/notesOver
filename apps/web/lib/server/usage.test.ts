import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveLimits, usageLimitExemption } from "./usage";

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

test("video credits come from the user, then an organization, then the default of 10", () => {
  const config = { ...production, DEFAULT_MONTHLY_VIDEOS: 10, DEFAULT_MONTHLY_USD: 0 };
  assert.deepEqual(resolveLimits({}, [], config), { monthlyVideos: 10, monthlyUsd: null, source: { videos: "default", usd: "default" } });
  assert.equal(resolveLimits({}, [null, { monthlyVideos: 25 }], config).monthlyVideos, 25);
  const own = resolveLimits({ limits: { monthlyVideos: 3 } }, [{ monthlyVideos: 25 }], config);
  assert.equal(own.monthlyVideos, 3);
  assert.equal(own.source.videos, "user");
  assert.equal(resolveLimits({ limits: { monthlyVideos: 0 } }, [], config).monthlyVideos, 0);
  assert.equal(resolveLimits({ platformRole: "admin" }, [], config).monthlyVideos, null);
});
