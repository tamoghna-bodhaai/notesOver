/**
 * Monthly usage and caps. A month is the calendar month in India time. Videos = render jobs started;
 * spend = every recorded model cost (planning, TTS, rendering repairs, tutor) in video_costs.
 * Platform admins and local testing are exempt. For other accounts, caps come from the user,
 * then the first organization with a limit, then the environment default (0 = none).
 */
import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "./db";
import type { UsageLimits } from "./db/schema";
import { env, type Env } from "./env";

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

export function usageLimitExemption(
  platformRole: string | null | undefined, config: Pick<Env, "NODE_ENV" | "AUTH_MODE" | "DEV_LOGIN"> = env(),
): "platform-admin" | "local-testing" | null {
  if (platformRole === "admin") return "platform-admin";
  if (config.NODE_ENV !== "production" && (config.DEV_LOGIN === "1" || config.AUTH_MODE === "demo")) return "local-testing";
  return null;
}

/** Caps from the user's own limits, then the first organization with one, then the environment default. Pure, so lists can resolve many users at once. */
export function resolveLimits(
  user: { limits?: UsageLimits | null; platformRole?: string | null } | undefined,
  orgLimits: (UsageLimits | null | undefined)[],
  config: Pick<Env, "NODE_ENV" | "AUTH_MODE" | "DEV_LOGIN" | "DEFAULT_MONTHLY_VIDEOS" | "DEFAULT_MONTHLY_USD"> = env(),
  opts: { ignoreExemption?: boolean } = {},
): EffectiveLimits {
  const exemption = opts.ignoreExemption ? null : usageLimitExemption(user?.platformRole, config);
  if (exemption) return { monthlyVideos: null, monthlyUsd: null, source: { videos: exemption, usd: exemption } };
  const pick = (k: keyof UsageLimits, def: number): [number | null, string] => {
    const own = user?.limits?.[k];
    if (own != null) return [own, "user"];
    const org = orgLimits.find((l) => l?.[k] != null);
    if (org) return [org[k]!, "organization"];
    return [def > 0 ? def : null, "default"];
  };
  const [monthlyVideos, sv] = pick("monthlyVideos", config.DEFAULT_MONTHLY_VIDEOS);
  const [monthlyUsd, su] = pick("monthlyUsd", config.DEFAULT_MONTHLY_USD);
  return { monthlyVideos, monthlyUsd, source: { videos: sv, usd: su } };
}

export async function effectiveLimits(userId: string): Promise<EffectiveLimits> {
  const [u] = await db().select({ limits: schema.users.limits, platformRole: schema.users.platformRole })
    .from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (usageLimitExemption(u?.platformRole)) return resolveLimits(u, []);
  const orgs = await db().select({ limits: schema.organizations.limits })
    .from(schema.orgMembers).innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgMembers.orgId))
    .where(eq(schema.orgMembers.userId, userId)).orderBy(schema.organizations.createdAt);
  return resolveLimits(u, orgs.map((o) => o.limits));
}

/** Throw a QuotaError if starting `count` more videos would pass this month's caps. */
export async function assertQuota(userId: string, count = 1) {
  const lim = await effectiveLimits(userId);
  if (lim.monthlyVideos == null && lim.monthlyUsd == null) return;
  const use = await monthUsage(userId);
  if (lim.monthlyVideos != null && use.videos + count > lim.monthlyVideos) {
    const left = Math.max(0, lim.monthlyVideos - use.videos);
    if (lim.monthlyVideos === 0) throw new QuotaError("Making new videos is turned off for your account. Ask your admin to set a monthly limit.");
    throw new QuotaError(left
      ? `You can make ${left} more video${left === 1 ? "" : "s"} this month (limit ${lim.monthlyVideos}). Select fewer items or ask your admin to raise the limit.`
      : `You've used all ${lim.monthlyVideos} videos for this month. Ask your admin to raise the limit.`);
  }
  if (lim.monthlyUsd != null && use.usd >= lim.monthlyUsd) {
    throw new QuotaError("You've reached this month's usage limit. Ask your admin to raise it.");
  }
}
