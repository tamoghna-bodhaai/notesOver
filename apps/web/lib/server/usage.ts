/**
 * Monthly usage and caps. A month is the calendar month in India time. Videos = render jobs started;
 * spend = every recorded model cost (planning, TTS, rendering repairs, tutor) in video_costs.
 * Cap resolution: the user's own limit → the first organization limit they belong to → env default (0 = none).
 */
import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "./db";
import type { UsageLimits } from "./db/schema";
import { env } from "./env";

export const TZ = "Asia/Kolkata";
export const monthStartSql = sql`(date_trunc('month', now() AT TIME ZONE ${sql.raw(`'${TZ}'`)}) AT TIME ZONE ${sql.raw(`'${TZ}'`)})`;

export class QuotaError extends Error { status = 402; }

export async function monthUsage(userId: string) {
  const [v] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.renderJobs)
    .where(and(eq(schema.renderJobs.userId, userId), gte(schema.renderJobs.createdAt, monthStartSql)));
  const [c] = await db().select({ usd: sql<number>`coalesce(sum(${schema.videoCosts.cost}), 0)::float8` }).from(schema.videoCosts)
    .where(and(eq(schema.videoCosts.userId, userId), sql`${schema.videoCosts.at} >= extract(epoch from ${monthStartSql})`));
  return { videos: v?.n ?? 0, usd: c?.usd ?? 0 };
}

export type EffectiveLimits = { monthlyVideos: number | null; monthlyUsd: number | null; source: { videos: string; usd: string } };

export async function effectiveLimits(userId: string): Promise<EffectiveLimits> {
  const [u] = await db().select({ limits: schema.users.limits }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  const orgs = await db().select({ limits: schema.organizations.limits, kind: schema.organizations.kind })
    .from(schema.orgMembers).innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgMembers.orgId))
    .where(eq(schema.orgMembers.userId, userId));
  const pick = (k: keyof UsageLimits, def: number): [number | null, string] => {
    const own = u?.limits?.[k];
    if (own != null) return [own, "user"];
    const org = orgs.find((o) => o.limits?.[k] != null);
    if (org) return [org.limits![k]!, "organization"];
    return [def > 0 ? def : null, "default"];
  };
  // Default caps protect a shared deployment; the single-user local demo only honours limits set explicitly.
  const demo = env().AUTH_MODE === "demo";
  const [monthlyVideos, sv] = pick("monthlyVideos", demo ? 0 : env().DEFAULT_MONTHLY_VIDEOS);
  const [monthlyUsd, su] = pick("monthlyUsd", demo ? 0 : env().DEFAULT_MONTHLY_USD);
  return { monthlyVideos, monthlyUsd, source: { videos: sv, usd: su } };
}

/** Throw a QuotaError if starting `count` more videos would pass this month's caps. */
export async function assertQuota(userId: string, count = 1) {
  const [lim, use] = await Promise.all([effectiveLimits(userId), monthUsage(userId)]);
  if (lim.monthlyVideos != null && use.videos + count > lim.monthlyVideos) {
    const left = Math.max(0, lim.monthlyVideos - use.videos);
    if (lim.monthlyVideos === 0) throw new QuotaError("Making new videos is turned off for your account. Ask your admin to set a monthly limit.");
    throw new QuotaError(left
      ? `You can make ${left} more video${left === 1 ? "" : "s"} this month (limit ${lim.monthlyVideos}). Select fewer items or ask your admin to raise the limit.`
      : `You've used all ${lim.monthlyVideos} videos for this month. Ask your admin to raise the limit.`);
  }
  if (lim.monthlyUsd != null && use.usd >= lim.monthlyUsd) {
    throw new QuotaError(`You've reached this month's spending limit ($${lim.monthlyUsd.toFixed(2)}). Ask your admin to raise it.`);
  }
}
