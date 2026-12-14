import assert from "node:assert/strict";
import { test } from "node:test";
import { nextReset, quotaProblem, resolveLimits, usageLimitExemption } from "./usage";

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
  const config = { ...production, DEFAULT_MONTHLY_VIDEOS: 10, DEFAULT_STUDENT_MONTHLY_VIDEOS: 20, DEFAULT_MONTHLY_USD: 0 };
  assert.deepEqual(resolveLimits({}, [], config), { monthlyVideos: 10, monthlyUsd: null, source: { videos: "default", usd: "default" } });
  assert.equal(resolveLimits({}, [null, { monthlyVideos: 25 }], config).monthlyVideos, 25);
  const own = resolveLimits({ limits: { monthlyVideos: 3 } }, [{ monthlyVideos: 25 }], config);
  assert.equal(own.monthlyVideos, 3);
  assert.equal(own.source.videos, "user");
  assert.equal(resolveLimits({ limits: { monthlyVideos: 0 } }, [], config).monthlyVideos, 0);
  assert.equal(resolveLimits({ platformRole: "admin" }, [], config).monthlyVideos, null);
});

test("students get the student default whatever organization they join, unless an admin sets their own limit", () => {
  const config = { ...production, DEFAULT_MONTHLY_VIDEOS: 10, DEFAULT_STUDENT_MONTHLY_VIDEOS: 20, DEFAULT_MONTHLY_USD: 0 };
  assert.equal(resolveLimits({ role: "student" }, [{ monthlyVideos: 500, monthlyUsd: 90 }], config).monthlyVideos, 20);
  assert.equal(resolveLimits({ role: "student" }, [{ monthlyVideos: 500, monthlyUsd: 90 }], config).monthlyUsd, null);
  assert.equal(resolveLimits({ role: "student", limits: { monthlyVideos: 50 } }, [], config).monthlyVideos, 50);
});

test("ENFORCE_LIMITS turns caps on for local testing", () => {
  assert.equal(usageLimitExemption(null, { ...development, DEV_LOGIN: "1", ENFORCE_LIMITS: "1" }), null);
  assert.equal(usageLimitExemption("admin", { ...development, DEV_LOGIN: "1", ENFORCE_LIMITS: "1" }), "platform-admin");
});

test("the last credit can be used and the next one is refused", () => {
  const lim = { monthlyVideos: 20, monthlyUsd: null };
  assert.equal(quotaProblem(lim, { videos: 19, usd: 0 }, 1, true), null);
  assert.match(quotaProblem(lim, { videos: 20, usd: 0 }, 1, true)!, /used all 20 videos this month\. You get 20 more on 1 /);
  assert.match(quotaProblem(lim, { videos: 19, usd: 0 }, 2, true)!, /1 video left/);
  assert.match(quotaProblem(lim, { videos: 20, usd: 0 }, 1, false)!, /Ask your admin/);
});

test("credits reset on the first of the next month in India", () => {
  assert.equal(nextReset(new Date("2026-12-14T10:00:00Z")), "1 January");
  assert.equal(nextReset(new Date("2026-11-30T20:00:00Z")), "1 January"); // already December in India
});
