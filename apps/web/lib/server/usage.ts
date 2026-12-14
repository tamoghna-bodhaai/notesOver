/**
 * Monthly usage and caps. A month is the calendar month in India time. Videos = rows in video_usage, one per
 * video started. Deleting a video doesn't give its credit back; a video that failed or never started does.
 * spend = every recorded model cost (planning, TTS, rendering repairs, tutor) in video_costs.
 * Platform admins and local testing (without ENFORCE_LIMITS=1) are exempt. Students get their own limit, else the
 * student default: their school's or teacher's organization limits never apply. For other accounts, caps come from the user,
 * then the first organization with a limit, then the environment default (0 = none).
 */
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "./db";
import type { UsageLimits } from "./db/schema";
import { env, type Env } from "./env";

export const TZ = "Asia/Kolkata";
export const monthStartSql = sql`(date_trunc('month', now() AT TIME ZONE ${sql.raw(`'${TZ}'`)}) AT TIME ZONE ${sql.raw(`'${TZ}'`)})`;

export class QuotaError extends Error { status = 402; }

export async function monthUsage(userId: string, q: Tx | ReturnType<typeof db> = db()) {
  const [v] = await q.select({ n: sql<number>`count(*)::int` }).from(schema.videoUsage)
    .where(and(eq(schema.videoUsage.userId, userId), gte(schema.videoUsage.createdAt, monthStartSql)));
  const [c] = await q.select({ usd: sql<number>`coalesce(sum(${schema.videoCosts.cost}), 0)::float8` }).from(schema.videoCosts)
    .where(and(eq(schema.videoCosts.userId, userId), sql`${schema.videoCosts.at} >= extract(epoch from ${monthStartSql})`));
  return { videos: v?.n ?? 0, usd: c?.usd ?? 0 };
}

export type EffectiveLimits = { monthlyVideos: number | null; monthlyUsd: number | null; source: { videos: string; usd: string } };

export function usageLimitExemption(
  platformRole: string | null | undefined, config: Pick<Env, "NODE_ENV" | "AUTH_MODE" | "DEV_LOGIN" | "ENFORCE_LIMITS"> = env(),
): "platform-admin" | "local-testing" | null {
  if (platformRole === "admin") return "platform-admin";
  if (config.NODE_ENV !== "production" && config.ENFORCE_LIMITS !== "1" && (config.DEV_LOGIN === "1" || config.AUTH_MODE === "demo")) return "local-testing";
  return null;
}

/** Caps from the user's own limits, then the first organization with one, then the environment default. Pure, so lists can resolve many users at once. */
export function resolveLimits(
  user: { limits?: UsageLimits | null; platformRole?: string | null; role?: string | null } | undefined,
  orgLimits: (UsageLimits | null | undefined)[],
  config: Pick<Env, "NODE_ENV" | "AUTH_MODE" | "DEV_LOGIN" | "ENFORCE_LIMITS" | "DEFAULT_STUDENT_MONTHLY_VIDEOS" | "DEFAULT_MONTHLY_VIDEOS" | "DEFAULT_MONTHLY_USD"> = env(),
  opts: { ignoreExemption?: boolean } = {},
): EffectiveLimits {
  const exemption = opts.ignoreExemption ? null : usageLimitExemption(user?.platformRole, config);
  if (exemption) return { monthlyVideos: null, monthlyUsd: null, source: { videos: exemption, usd: exemption } };
  const student = user?.role === "student";
  const pick = (k: keyof UsageLimits, def: number): [number | null, string] => {
    const own = user?.limits?.[k];
    if (own != null) return [own, "user"];
    const org = student ? undefined : orgLimits.find((l) => l?.[k] != null);
    if (org) return [org[k]!, "organization"];
    return [def > 0 ? def : null, "default"];
  };
  const [monthlyVideos, sv] = pick("monthlyVideos", student ? config.DEFAULT_STUDENT_MONTHLY_VIDEOS : config.DEFAULT_MONTHLY_VIDEOS);
  const [monthlyUsd, su] = pick("monthlyUsd", config.DEFAULT_MONTHLY_USD);
  return { monthlyVideos, monthlyUsd, source: { videos: sv, usd: su } };
}

export async function effectiveLimits(userId: string): Promise<EffectiveLimits> {
  const [u] = await db().select({ limits: schema.users.limits, platformRole: schema.users.platformRole, role: schema.users.role })
    .from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (usageLimitExemption(u?.platformRole)) return resolveLimits(u, []);
  const orgs = await db().select({ limits: schema.organizations.limits })
    .from(schema.orgMembers).innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgMembers.orgId))
    .where(eq(schema.orgMembers.userId, userId)).orderBy(schema.organizations.createdAt);
  return resolveLimits(u, orgs.map((o) => o.limits));
}

/** "1 January": when this month's credits come back (India time). */
export function nextReset(now = new Date()) {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(Date.UTC(y, m, 1)));
}

/** Why `count` more videos would pass the caps, or null when they fit. */
export function quotaProblem(lim: Pick<EffectiveLimits, "monthlyVideos" | "monthlyUsd">, use: { videos: number; usd: number }, count: number, student: boolean): string | null {
  const cap = lim.monthlyVideos;
  if (cap != null && use.videos + count > cap) {
    const left = Math.max(0, cap - use.videos);
    if (cap === 0) return student ? "Making new videos is turned off for your account." : "Making new videos is turned off for your account. Ask your admin to set a monthly limit.";
    if (student) {
      return left
        ? `You have ${left} video${left === 1 ? "" : "s"} left this month. Ask for fewer at once.`
        : `You've used all ${cap} videos this month. You get ${cap} more on ${nextReset()}.`;
    }
    return left
      ? `You can make ${left} more video${left === 1 ? "" : "s"} this month (limit ${cap}). Select fewer items or ask your admin to raise the limit.`
      : `You've used all ${cap} videos for this month. Ask your admin to raise the limit.`;
  }
  if (lim.monthlyUsd != null && use.usd >= lim.monthlyUsd) {
    return student ? `You've reached this month's limit. It resets on ${nextReset()}.` : "You've reached this month's usage limit. Ask your admin to raise it.";
  }
  return null;
}

/**
 * Take one credit per video id, or throw a QuotaError and take none. Checking and recording happen under one
 * per-user lock, so requests sent together can't pass the cap. Give credits back with `releaseVideos` when a
 * job can't be created.
 */
export async function reserveVideos(userId: string, videoIds: string[]) {
  if (!videoIds.length) return;
  const lim = await effectiveLimits(userId);
  const [u] = await db().select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  await db().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`credits:${userId}`}, 0))`);
    if (lim.monthlyVideos != null || lim.monthlyUsd != null) {
      const problem = quotaProblem(lim, await monthUsage(userId, tx), videoIds.length, u?.role === "student");
      if (problem) throw new QuotaError(problem);
    }
    const added = await tx.insert(schema.videoUsage).values(videoIds.map((videoId) => ({ userId, videoId }))).onConflictDoNothing().returning({ id: schema.videoUsage.videoId });
    // An id is spent for good, or deleting a video and reusing its id would be a free one.
    if (added.length !== videoIds.length) throw new Error("A video with this id already exists.");
  });
}

export async function releaseVideos(userId: string, videoIds: string[]) {
  if (videoIds.length) await db().delete(schema.videoUsage).where(and(eq(schema.videoUsage.userId, userId), inArray(schema.videoUsage.videoId, videoIds)));
}
