/**
 * Admin panel data and actions.
 * Scope: platform admins (users.platform_role = 'admin') see and manage everyone. Owners/admins of a school or
 * institute organization see that organization's members and can invite, change member roles and remove members.
 * Account-wide actions (suspend, limits, platform role, sign-out-everywhere, delete) are platform-admin only.
 */
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "./db";
import type { UsageLimits } from "./db/schema";
import type { User } from "./auth";
import { audit } from "./audit";
import { effectiveLimits, monthStartSql, monthUsage, resolveLimits, TZ, type EffectiveLimits } from "./usage";
import { normalizeEmail, normalizePhone } from "./accounts";
import { deleteAllLessons } from "./lessons";
import * as storage from "./storage";
import { costSummary, retryJob } from "./jobs";
import { notifyVideo } from "./notifications";

export type AdminScope = { platform: true; orgIds: string[] } | { platform: false; orgIds: string[] };

export class AdminError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const ORG_ROLES = ["owner", "admin", "teacher", "student"] as const;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function adminScope(user: User): Promise<AdminScope | null> {
  const rows = await db().select({ orgId: schema.orgMembers.orgId }).from(schema.orgMembers)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgMembers.orgId))
    .where(and(eq(schema.orgMembers.userId, user.id), inArray(schema.orgMembers.role, ["owner", "admin"]), sql`${schema.organizations.kind} <> 'personal'`));
  const orgIds = rows.map((r) => r.orgId);
  if (user.platformRole === "admin") return { platform: true, orgIds };
  return orgIds.length ? { platform: false, orgIds } : null;
}

export function requirePlatform(scope: AdminScope) {
  if (!scope.platform) throw new AdminError("Only platform admins can do that.", 403);
}

/** SQL predicate limiting a users row (table or alias `t`) to the scope; always excludes per-lesson invite identities. */
function userInScope(scope: AdminScope, t: "users" | "u" = "users"): SQL {
  const a = sql.raw(t === "u" ? "u" : '"users"');
  const real = sql`${a}.auth_provider <> 'lesson-invite'`;
  if (scope.platform) return real;
  if (!scope.orgIds.length) return sql`false`;
  return sql`(${real} and ${a}.id in (select user_id from org_members where org_id in (${sql.join(scope.orgIds.map((id) => sql`${id}::uuid`), sql`, `)})))`;
}

async function assertUserInScope(scope: AdminScope, userId: string) {
  if (!UUID.test(userId)) throw new AdminError("User not found.", 404);
  const [row] = await db().select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.id, userId), userInScope(scope))).limit(1);
  if (!row) throw new AdminError("User not found.", 404);
}

function assertOrgInScope(scope: AdminScope, orgId: string) {
  if (!UUID.test(orgId)) throw new AdminError("Organization not found.", 404);
  if (!scope.platform && !scope.orgIds.includes(orgId)) throw new AdminError("Organization not found.", 404);
}

/* ---------------- overview ---------------- */

export async function overview(scope: AdminScope) {
  const inScope = userInScope(scope);
  const scopedIds = sql`(select id from users where ${inScope})`;
  const one = async <T>(q: SQL) => ((await db().execute(q)).rows[0] ?? {}) as T;
  const totals = await one<{ users: number; active7: number; active1: number; new30: number; suspended: number }>(sql`
    select count(*)::int as users,
      count(*) filter (where last_seen_at > now() - interval '7 days')::int as active7,
      count(*) filter (where last_seen_at > now() - interval '1 day')::int as active1,
      count(*) filter (where created_at > now() - interval '30 days')::int as new30,
      count(*) filter (where status <> 'active')::int as suspended
    from users where ${inScope}`);
  const month = await one<{ videos: number; failed: number; done: number }>(sql`
    select count(*)::int as videos, count(*) filter (where state = 'failed')::int as failed, count(*) filter (where state = 'done')::int as done
    from render_jobs where created_at >= ${monthStartSql} and user_id in ${scopedIds}`);
  const spend = await one<{ usd: number }>(sql`
    select coalesce(sum(cost), 0)::float8 as usd from video_costs where at >= extract(epoch from ${monthStartSql}) and user_id in ${scopedIds}`);
  const invites = await one<{ n: number }>(sql`
    select count(*)::int as n from invites where accepted_at is null and revoked_at is null and expires_at > now()
    ${scope.platform ? sql`` : sql`and org_id in (${sql.join(scope.orgIds.map((id) => sql`${id}::uuid`), sql`, `)})`}`);
  const days = (await db().execute(sql`
    with d as (select generate_series((now() at time zone ${TZ})::date - 29, (now() at time zone ${TZ})::date, interval '1 day')::date as day)
    select to_char(d.day, 'YYYY-MM-DD') as day,
      (select count(*) from users u where (u.created_at at time zone ${TZ})::date = d.day and u.id in ${scopedIds})::int as signups,
      (select count(*) from render_jobs j where (j.created_at at time zone ${TZ})::date = d.day and j.user_id in ${scopedIds})::int as videos,
      (select coalesce(sum(c.cost), 0) from video_costs c where (to_timestamp(c.at) at time zone ${TZ})::date = d.day and c.user_id in ${scopedIds})::float8 as usd
    from d order by d.day`)).rows as { day: string; signups: number; videos: number; usd: number }[];
  const top = (await db().execute(sql`
    select u.id, u.name, u.email, u.phone, coalesce(sum(c.cost), 0)::float8 as usd, count(distinct c.video_id)::int as videos
    from video_costs c join users u on u.id = c.user_id
    where c.at >= extract(epoch from ${monthStartSql}) and ${userInScope(scope, "u")}
    group by u.id order by usd desc limit 5`)).rows as { id: string; name: string | null; email: string | null; phone: string | null; usd: number; videos: number }[];
  return { totals, month, spend: spend.usd ?? 0, pendingInvites: invites.n ?? 0, days, top };
}

/* ---------------- users ---------------- */

export type UserListRow = {
  id: string; name: string | null; email: string | null; phone: string | null; status: string; platformRole: string | null; role: string;
  createdAt: string; lastSeenAt: string | null; orgs: { id: string; name: string; role: string }[];
  videosMonth: number; usdMonth: number; videosTotal: number; usdTotal: number; lessons: number;
  /** The user's own override (null = inherits), and the cap that actually applies this month. */
  ownLimits: UsageLimits | null; limits: EffectiveLimits;
  /** The cap that would apply without an exemption (platform admin, local testing), so admins see what they set. */
  configuredVideos: number | null;
};

export async function listUsers(scope: AdminScope, opts: { q?: string; status?: string; sort?: string; page?: number; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 500);
  const page = Math.max(opts.page ?? 1, 1);
  const conds: SQL[] = [userInScope(scope, "u")];
  const q = opts.q?.trim().toLowerCase();
  if (q) conds.push(sql`(lower(coalesce(u.name, '')) like ${"%" + q + "%"} or lower(coalesce(u.email, '')) like ${"%" + q + "%"} or coalesce(u.phone, '') like ${"%" + q + "%"})`);
  if (opts.status === "active" || opts.status === "suspended") conds.push(sql`u.status = ${opts.status}`);
  if (opts.status === "admins") conds.push(sql`u.platform_role = 'admin'`);
  const order = {
    spend: sql`usd_month desc, u.created_at desc`,
    videos: sql`videos_month desc, u.created_at desc`,
    seen: sql`u.last_seen_at desc nulls last`,
    name: sql`lower(coalesce(u.name, u.email, u.phone)) asc`,
  }[opts.sort ?? ""] ?? sql`u.created_at desc`;
  const where = sql.join(conds.map((c) => sql`(${c})`), sql` and `);
  const rows = (await db().execute(sql`
    select u.id, u.name, u.email, u.phone, u.status, u.platform_role, u.role, u.created_at, u.last_seen_at, u.limits,
      coalesce((select json_agg(json_build_object('id', o.id, 'name', o.name, 'role', m.role, 'limits', o.limits) order by o.created_at)
        from org_members m join organizations o on o.id = m.org_id where m.user_id = u.id), '[]') as orgs,
      (select count(*) from video_usage j where j.user_id = u.id and j.created_at >= ${monthStartSql})::int as videos_month,
      (select coalesce(sum(c.cost), 0) from video_costs c where c.user_id = u.id and c.at >= extract(epoch from ${monthStartSql}))::float8 as usd_month,
      (select count(*) from render_jobs j where j.user_id = u.id)::int as videos_total,
      (select coalesce(sum(c.cost), 0) from video_costs c where c.user_id = u.id)::float8 as usd_total,
      (select count(*) from lessons l where l.user_id = u.id and l.kind <> 'study')::int as lessons,
      count(*) over()::int as total
    from users u where ${where} order by ${order} limit ${limit} offset ${(page - 1) * limit}`)).rows as Record<string, unknown>[];
  const total = Number(rows[0]?.total ?? 0);
  return {
    total, page, limit,
    users: rows.map((r): UserListRow => {
      const orgs = r.orgs as (UserListRow["orgs"][number] & { limits: UsageLimits | null })[];
      const ownLimits = (r.limits as UsageLimits | null) ?? null;
      return {
      id: r.id as string, name: r.name as string | null, email: r.email as string | null, phone: r.phone as string | null,
      status: r.status as string, platformRole: r.platform_role as string | null, role: r.role as string,
      createdAt: new Date(r.created_at as string).toISOString(), lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at as string).toISOString() : null,
      orgs: orgs.map(({ id, name, role }) => ({ id, name, role })), videosMonth: r.videos_month as number, usdMonth: r.usd_month as number,
      videosTotal: r.videos_total as number, usdTotal: r.usd_total as number, lessons: r.lessons as number,
      ownLimits, limits: resolveLimits({ limits: ownLimits, platformRole: r.platform_role as string | null, role: r.role as string }, orgs.map((o) => o.limits)),
      configuredVideos: resolveLimits({ limits: ownLimits, role: r.role as string }, orgs.map((o) => o.limits), undefined, { ignoreExemption: true }).monthlyVideos,
      };
    }),
  };
}

export async function userDetail(scope: AdminScope, userId: string) {
  await assertUserInScope(scope, userId);
  const [user] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  const orgs = await db().select({ id: schema.organizations.id, name: schema.organizations.name, kind: schema.organizations.kind, role: schema.orgMembers.role })
    .from(schema.orgMembers).innerJoin(schema.organizations, eq(schema.organizations.id, schema.orgMembers.orgId))
    .where(eq(schema.orgMembers.userId, userId));
  const [limits, month] = await Promise.all([effectiveLimits(userId), monthUsage(userId)]);
  const months = (await db().execute(sql`
    with m as (select generate_series(date_trunc('month', now() at time zone ${TZ}) - interval '5 months', date_trunc('month', now() at time zone ${TZ}), interval '1 month') as month)
    select to_char(m.month, 'YYYY-MM') as month,
      (select count(*) from video_usage j where j.user_id = ${userId} and date_trunc('month', j.created_at at time zone ${TZ}) = m.month)::int as videos,
      (select coalesce(sum(c.cost), 0) from video_costs c where c.user_id = ${userId} and date_trunc('month', to_timestamp(c.at) at time zone ${TZ}) = m.month)::float8 as usd
    from m order by m.month`)).rows as { month: string; videos: number; usd: number }[];
  const byStage = (await db().execute(sql`
    select stage, count(*)::int as calls, coalesce(sum(cost), 0)::float8 as usd from video_costs
    where user_id = ${userId} and at >= extract(epoch from ${monthStartSql}) group by stage order by usd desc`)).rows as { stage: string; calls: number; usd: number }[];
  const jobs = (await db().execute(sql`
    select j.video_id, j.state, j.stage, j.error, j.created_at, j.finished_at, left(j.request->>'problem', 140) as problem,
      (select coalesce(sum(c.cost), 0) from video_costs c where c.user_id = j.user_id and c.video_id = j.video_id)::float8 as usd
    from render_jobs j where j.user_id = ${userId} order by j.created_at desc limit 25`)).rows as { video_id: string; state: string; stage: string; error: string | null; created_at: string; finished_at: string | null; problem: string | null; usd: number }[];
  const corpusCosts = (await db().execute(sql`
    select substring(c.video_id from 8) as corpus_id, max(p.name) as name,
      count(*)::int as calls, count(*) filter (where c.cost is null)::int as pending,
      coalesce(sum(c.cost), 0)::float8 as usd, max(c.at)::float8 as last_at
    from video_costs c left join corpora p on c.video_id = 'corpus:' || p.id::text
    where c.user_id = ${userId} and c.stage = 'corpus' and c.video_id like 'corpus:%'
    group by c.video_id order by max(c.at) desc`)).rows as { corpus_id: string; name: string | null; calls: number; pending: number; usd: number; last_at: number }[];
  const counts = (await db().execute(sql`
    select (select count(*) from lessons where user_id = ${userId} and kind <> 'study')::int as lessons,
      (select count(*) from materials where user_id = ${userId})::int as materials,
      (select count(*) from tutor_sessions where user_id = ${userId})::int as tutor_sessions,
      (select count(*) from users s join lessons l on l.id = s.invite_lesson_id where l.user_id = ${userId} and s.auth_provider = 'lesson-invite')::int as student_links,
      exists(select 1 from voice_profiles where user_id = ${userId} and reference_key is not null) as voice`)).rows[0] as { lessons: number; materials: number; tutor_sessions: number; student_links: number; voice: boolean };
  const sessions = await db().select({ id: schema.sessions.id, method: schema.sessions.method, userAgent: schema.sessions.userAgent, ip: schema.sessions.ip, createdAt: schema.sessions.createdAt, lastUsedAt: schema.sessions.lastUsedAt, expiresAt: schema.sessions.expiresAt })
    .from(schema.sessions).where(and(eq(schema.sessions.userId, userId), sql`${schema.sessions.expiresAt} > now()`)).orderBy(desc(schema.sessions.lastUsedAt));
  const events = await auditLog(scope, { userId, limit: 30 });
  return { user, orgs, limits, month, months, byStage, jobs, corpusCosts, counts, sessions: scope.platform ? sessions : [], events: events.events };
}

type UserPatch = { status?: unknown; platformRole?: unknown; limits?: unknown; name?: unknown };

export async function updateUser(actor: User, scope: AdminScope, userId: string, patch: UserPatch, req: Request) {
  await assertUserInScope(scope, userId);
  const set: Partial<typeof schema.users.$inferInsert> = {};
  const changes: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    if (typeof patch.name !== "string" || patch.name.trim().length > 80) throw new AdminError("Names can be up to 80 characters.");
    set.name = patch.name.trim() || null; changes.name = set.name;
  }
  if (patch.status !== undefined) {
    requirePlatform(scope);
    if (patch.status !== "active" && patch.status !== "suspended") throw new AdminError("Status must be active or suspended.");
    if (userId === actor.id) throw new AdminError("You can't suspend your own account.");
    set.status = patch.status; changes.status = patch.status;
  }
  if (patch.platformRole !== undefined) {
    requirePlatform(scope);
    if (patch.platformRole !== null && patch.platformRole !== "admin") throw new AdminError("Platform role must be admin or none.");
    if (userId === actor.id && patch.platformRole === null) throw new AdminError("You can't remove your own admin access.");
    set.platformRole = patch.platformRole; changes.platformRole = patch.platformRole;
  }
  if (patch.limits !== undefined) {
    requirePlatform(scope);
    set.limits = parseLimits(patch.limits); changes.limits = set.limits;
  }
  if (!Object.keys(set).length) throw new AdminError("Nothing to change.");
  await db().update(schema.users).set({ ...set, updatedAt: new Date() }).where(eq(schema.users.id, userId));
  if (set.status === "suspended") await db().delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await audit({ actorId: actor.id, action: "admin.user.update", targetType: "user", targetId: userId, meta: changes, req });
}

function parseLimits(v: unknown): UsageLimits | null {
  if (v === null) return null;
  if (typeof v !== "object") throw new AdminError("Limits must be an object.");
  const o = v as Record<string, unknown>;
  const num = (x: unknown, max: number) => {
    if (x === null || x === undefined || x === "") return null;
    const n = Number(x);
    if (!Number.isFinite(n) || n < 0 || n > max) throw new AdminError(`Limits must be between 0 and ${max}.`);
    return n;
  };
  const out = { monthlyVideos: num(o.monthlyVideos, 100_000), monthlyUsd: num(o.monthlyUsd, 1_000_000) };
  return out.monthlyVideos == null && out.monthlyUsd == null ? null : out;
}

export async function revokeSessions(actor: User, scope: AdminScope, userId: string, req: Request) {
  requirePlatform(scope);
  await assertUserInScope(scope, userId);
  const r = await db().delete(schema.sessions).where(eq(schema.sessions.userId, userId)).returning({ id: schema.sessions.id });
  await audit({ actorId: actor.id, action: "admin.user.sign_out_everywhere", targetType: "user", targetId: userId, meta: { sessions: r.length }, req });
  return r.length;
}

export async function deleteUser(actor: User, scope: AdminScope, userId: string, req: Request) {
  requirePlatform(scope);
  await assertUserInScope(scope, userId);
  if (userId === actor.id) throw new AdminError("You can't delete your own account here.");
  const [u] = await db().select({ platformRole: schema.users.platformRole, email: schema.users.email, phone: schema.users.phone }).from(schema.users).where(eq(schema.users.id, userId));
  if (u?.platformRole === "admin") throw new AdminError("Remove platform admin access before deleting this account.");
  await deleteAllLessons(userId);
  await db().delete(schema.organizations).where(and(eq(schema.organizations.createdBy, userId), eq(schema.organizations.kind, "personal")));
  await db().delete(schema.users).where(eq(schema.users.id, userId));
  await storage.removePrefix(storage.keys.user(userId)).catch((e) => console.warn("[admin] storage cleanup failed", userId, e));
  await audit({ actorId: actor.id, action: "admin.user.delete", targetType: "user", targetId: userId, meta: { email: u?.email, phone: u?.phone }, req });
}

/* ---------------- organizations & members ---------------- */

export async function listOrgs(scope: AdminScope, opts: { includePersonal?: boolean } = {}) {
  const conds: SQL[] = [];
  if (!scope.platform) conds.push(scope.orgIds.length ? sql`o.id in (${sql.join(scope.orgIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql`false`);
  if (!opts.includePersonal) conds.push(sql`o.kind <> 'personal'`);
  const where = conds.length ? sql`where ${sql.join(conds, sql` and `)}` : sql``;
  return (await db().execute(sql`
    select o.id, o.name, o.kind, o.limits, o.created_at,
      (select count(*) from org_members m where m.org_id = o.id)::int as members,
      (select count(*) from org_members m where m.org_id = o.id and m.role = 'student')::int as students,
      (select coalesce(sum(c.cost), 0) from video_costs c where c.at >= extract(epoch from ${monthStartSql}) and c.user_id in (select user_id from org_members m where m.org_id = o.id))::float8 as usd_month
    from organizations o ${where} order by o.created_at desc`)).rows as { id: string; name: string; kind: string; limits: UsageLimits | null; created_at: string; members: number; students: number; usd_month: number }[];
}

export async function orgDetail(scope: AdminScope, orgId: string) {
  assertOrgInScope(scope, orgId);
  const [org] = await db().select().from(schema.organizations).where(eq(schema.organizations.id, orgId)).limit(1);
  if (!org) throw new AdminError("Organization not found.", 404);
  const members = (await db().execute(sql`
    select u.id, u.name, u.email, u.phone, u.status, u.last_seen_at, m.role, m.created_at as joined_at,
      (select count(*) from video_usage j where j.user_id = u.id and j.created_at >= ${monthStartSql})::int as videos_month,
      (select coalesce(sum(c.cost), 0) from video_costs c where c.user_id = u.id and c.at >= extract(epoch from ${monthStartSql}))::float8 as usd_month
    from org_members m join users u on u.id = m.user_id where m.org_id = ${orgId}::uuid
    order by array_position(array['owner','admin','teacher','student'], m.role), lower(coalesce(u.name, u.email, u.phone))`)).rows as { id: string; name: string | null; email: string | null; phone: string | null; status: string; last_seen_at: string | null; role: string; joined_at: string; videos_month: number; usd_month: number }[];
  const invites = await listInvites(scope, { orgId });
  return { org, members, invites };
}

export async function createOrg(actor: User, scope: AdminScope, b: { name?: unknown; kind?: unknown }, req: Request) {
  requirePlatform(scope);
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 120) throw new AdminError("Enter an organization name up to 120 characters.");
  const kind = b.kind === "institute" ? "institute" : "school";
  const [org] = await db().insert(schema.organizations).values({ name, kind, createdBy: actor.id }).returning();
  await audit({ actorId: actor.id, action: "admin.org.create", targetType: "org", targetId: org.id, orgId: org.id, meta: { name, kind }, req });
  return org;
}

export async function updateOrg(actor: User, scope: AdminScope, orgId: string, b: { name?: unknown; limits?: unknown }, req: Request) {
  assertOrgInScope(scope, orgId);
  const set: Partial<typeof schema.organizations.$inferInsert> = {};
  if (b.name !== undefined) {
    if (typeof b.name !== "string" || !b.name.trim() || b.name.trim().length > 120) throw new AdminError("Enter an organization name up to 120 characters.");
    set.name = b.name.trim();
  }
  if (b.limits !== undefined) { requirePlatform(scope); set.limits = parseLimits(b.limits); }
  if (!Object.keys(set).length) throw new AdminError("Nothing to change.");
  await db().update(schema.organizations).set({ ...set, updatedAt: new Date() }).where(eq(schema.organizations.id, orgId));
  await audit({ actorId: actor.id, action: "admin.org.update", targetType: "org", targetId: orgId, orgId, meta: set, req });
}

export async function setMemberRole(actor: User, scope: AdminScope, orgId: string, userId: string, role: unknown, req: Request) {
  assertOrgInScope(scope, orgId);
  if (!UUID.test(userId)) throw new AdminError("User not found.", 404);
  if (typeof role !== "string" || !(ORG_ROLES as readonly string[]).includes(role)) throw new AdminError("Role must be owner, admin, teacher or student.");
  if (role === "owner" && !scope.platform) throw new AdminError("Only platform admins can make someone an owner.", 403);
  const [m] = await db().select().from(schema.orgMembers).where(and(eq(schema.orgMembers.orgId, orgId), eq(schema.orgMembers.userId, userId))).limit(1);
  if (!m) throw new AdminError("That person isn't a member of this organization.", 404);
  if (m.role === "owner" && !scope.platform) throw new AdminError("Only platform admins can change an owner's role.", 403);
  if (userId === actor.id && !scope.platform) throw new AdminError("You can't change your own role.");
  await db().update(schema.orgMembers).set({ role }).where(and(eq(schema.orgMembers.orgId, orgId), eq(schema.orgMembers.userId, userId)));
  await audit({ actorId: actor.id, action: "admin.member.role", targetType: "user", targetId: userId, orgId, meta: { from: m.role, to: role }, req });
}

export async function removeMember(actor: User, scope: AdminScope, orgId: string, userId: string, req: Request) {
  assertOrgInScope(scope, orgId);
  if (!UUID.test(userId)) throw new AdminError("User not found.", 404);
  const [m] = await db().select().from(schema.orgMembers).where(and(eq(schema.orgMembers.orgId, orgId), eq(schema.orgMembers.userId, userId))).limit(1);
  if (!m) throw new AdminError("That person isn't a member of this organization.", 404);
  if (m.role === "owner" && !scope.platform) throw new AdminError("Only platform admins can remove an owner.", 403);
  if (userId === actor.id) throw new AdminError("You can't remove yourself.");
  await db().delete(schema.orgMembers).where(and(eq(schema.orgMembers.orgId, orgId), eq(schema.orgMembers.userId, userId)));
  // Nobody is left without a workspace: give them a personal one back.
  const [still] = await db().select().from(schema.orgMembers).where(eq(schema.orgMembers.userId, userId)).limit(1);
  if (!still) {
    const [org] = await db().insert(schema.organizations).values({ name: "My workspace", kind: "personal", createdBy: userId }).returning();
    await db().insert(schema.orgMembers).values({ orgId: org.id, userId, role: "owner" });
  }
  await audit({ actorId: actor.id, action: "admin.member.remove", targetType: "user", targetId: userId, orgId, meta: { role: m.role }, req });
}

/* ---------------- invites ---------------- */

export async function listInvites(scope: AdminScope, opts: { orgId?: string; all?: boolean } = {}) {
  const i = schema.invites;
  const conds: SQL[] = [];
  if (!opts.all) conds.push(and(isNull(i.acceptedAt), isNull(i.revokedAt))!);
  if (opts.orgId) conds.push(eq(i.orgId, opts.orgId));
  if (!scope.platform) conds.push(scope.orgIds.length ? inArray(i.orgId, scope.orgIds) : sql`false`);
  return db().select({ id: i.id, orgId: i.orgId, orgName: schema.organizations.name, email: i.email, phone: i.phone, role: i.role, expiresAt: i.expiresAt, acceptedAt: i.acceptedAt, revokedAt: i.revokedAt, createdAt: i.createdAt, invitedBy: schema.users.name })
    .from(i).innerJoin(schema.organizations, eq(schema.organizations.id, i.orgId)).leftJoin(schema.users, eq(schema.users.id, i.invitedBy))
    .where(conds.length ? and(...conds) : undefined).orderBy(desc(i.createdAt)).limit(500);
}

/**
 * Invite people by email and/or phone (one per line or comma-separated). Platform admins without an organization
 * pick can invite into "personal" mode: the person signs up and gets their own workspace (orgId = null).
 */
export async function createInvites(actor: User, scope: AdminScope, b: { contacts?: unknown; role?: unknown; orgId?: unknown; days?: unknown }, req: Request) {
  const raw = typeof b.contacts === "string" ? b.contacts : "";
  const parts = raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new AdminError("Enter at least one email or phone number.");
  if (parts.length > 200) throw new AdminError("Invite up to 200 people at a time.");
  const role = typeof b.role === "string" && (ORG_ROLES as readonly string[]).includes(b.role) ? b.role : "teacher";
  if (role === "owner" && !scope.platform) throw new AdminError("Only platform admins can invite owners.", 403);
  let orgId = typeof b.orgId === "string" && b.orgId ? b.orgId : null;
  if (orgId) assertOrgInScope(scope, orgId);
  else if (!scope.platform) orgId = scope.orgIds[0];
  if (!orgId) {
    // A personal invite still needs an org row to hang on: create the invitee's workspace when they accept.
    requirePlatform(scope);
    const [org] = await db().insert(schema.organizations).values({ name: "Personal workspace", kind: "personal", createdBy: actor.id }).returning();
    orgId = org.id;
  }
  const days = Math.min(Math.max(Number(b.days) || 14, 1), 90);
  const bad: string[] = [];
  const rows: (typeof schema.invites.$inferInsert)[] = [];
  for (const p of parts) {
    const email = normalizeEmail(p);
    const phone = email ? null : normalizePhone(p);
    if (!email && !phone) { bad.push(p); continue; }
    rows.push({ orgId, email, phone, role, invitedBy: actor.id, expiresAt: new Date(Date.now() + days * 86_400_000) });
  }
  if (bad.length) throw new AdminError(`These don't look like an email or phone number: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? "…" : ""}`);
  const created = await db().insert(schema.invites).values(rows).returning({ id: schema.invites.id });
  await audit({ actorId: actor.id, action: "admin.invite.create", targetType: "org", targetId: orgId, orgId, meta: { count: rows.length, role }, req });
  return { created: created.length };
}

export async function revokeInvite(actor: User, scope: AdminScope, inviteId: string, req: Request) {
  if (!UUID.test(inviteId)) throw new AdminError("Invite not found.", 404);
  const [inv] = await db().select().from(schema.invites).where(eq(schema.invites.id, inviteId)).limit(1);
  if (!inv) throw new AdminError("Invite not found.", 404);
  assertOrgInScope(scope, inv.orgId);
  if (inv.acceptedAt) throw new AdminError("That invite was already accepted.");
  await db().update(schema.invites).set({ revokedAt: new Date() }).where(eq(schema.invites.id, inviteId));
  await audit({ actorId: actor.id, action: "admin.invite.revoke", targetType: "invite", targetId: inviteId, orgId: inv.orgId, meta: { email: inv.email, phone: inv.phone }, req });
}

/* ---------------- audit log ---------------- */

export async function auditLog(scope: AdminScope, opts: { userId?: string; action?: string; page?: number; limit?: number } = {}) {
  const e = schema.auditEvents;
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const page = Math.max(opts.page ?? 1, 1);
  const conds: SQL[] = [];
  if (opts.userId && !UUID.test(opts.userId)) return { events: [], page, hasMore: false };
  if (opts.userId) conds.push(sql`(${e.actorId} = ${opts.userId} or (${e.targetType} = 'user' and ${e.targetId} = ${opts.userId}))`);
  if (opts.action) conds.push(sql`${e.action} like ${opts.action.replace(/[%_]/g, "") + "%"}`);
  if (!scope.platform) {
    const ids = scope.orgIds.length ? sql.join(scope.orgIds.map((id) => sql`${id}::uuid`), sql`, `) : sql`null`;
    conds.push(sql`(${e.orgId} in (${ids}) or ${e.actorId} in (select user_id from org_members where org_id in (${ids})))`);
  }
  const actor = schema.users;
  const rows = await db().select({ id: e.id, at: e.at, action: e.action, targetType: e.targetType, targetId: e.targetId, orgId: e.orgId, ip: e.ip, meta: e.meta, actorId: e.actorId, actorName: actor.name, actorEmail: actor.email, actorPhone: actor.phone })
    .from(e).leftJoin(actor, eq(actor.id, e.actorId)).where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(e.at)).limit(limit + 1).offset((page - 1) * limit);
  return { events: rows.slice(0, limit), page, hasMore: rows.length > limit };
}

/* ---------------- videos (generation jobs, costs, timings, errors) ---------------- */

export type VideoListRow = {
  userId: string; videoId: string; user: { name: string | null; email: string | null; phone: string | null };
  problem: string | null; title: string | null; state: string; stage: string; error: string | null; batchId: string | null;
  length: string | null; style: string | null; narrator: string | null;
  createdAt: string; startedAt: string | null; finishedAt: string | null; seconds: number | null;
  usd: number; calls: number; pending: number;
};

const VIDEO_STATES = ["done", "failed", "rendering", "planning", "review", "paused"] as const;

/** Every generation job in scope, with its cost, wall-clock time and error. Plus summary stats for the filtered set. */
export async function listVideos(scope: AdminScope, opts: { q?: string; state?: string; userId?: string; sort?: string; days?: number; page?: number; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const page = Math.max(opts.page ?? 1, 1);
  const conds: SQL[] = [userInScope(scope, "u")];
  if (opts.state && (VIDEO_STATES as readonly string[]).includes(opts.state)) conds.push(sql`j.state = ${opts.state}`);
  if (opts.userId && UUID.test(opts.userId)) conds.push(sql`j.user_id = ${opts.userId}::uuid`);
  if (opts.days && opts.days > 0) conds.push(sql`j.created_at >= now() - make_interval(days => ${Math.min(opts.days, 3650)})`);
  const q = opts.q?.trim().toLowerCase();
  if (q) conds.push(sql`(lower(coalesce(j.request->>'problem', '')) like ${"%" + q + "%"} or lower(coalesce(j.error, '')) like ${"%" + q + "%"} or j.video_id = ${q}
    or lower(coalesce(u.name, '')) like ${"%" + q + "%"} or lower(coalesce(u.email, '')) like ${"%" + q + "%"})`);
  const where = sql.join(conds.map((c) => sql`(${c})`), sql` and `);
  const order = {
    cost: sql`usd desc, j.created_at desc`,
    slow: sql`seconds desc nulls last, j.created_at desc`,
  }[opts.sort ?? ""] ?? sql`j.created_at desc`;
  const rows = (await db().execute(sql`
    with c as (select user_id, video_id, coalesce(sum(cost), 0)::float8 as usd, count(*)::int as calls, count(*) filter (where cost is null)::int as pending
      from video_costs group by user_id, video_id)
    select j.user_id, j.video_id, j.state, j.stage, j.error, j.batch_id, j.created_at, j.started_at, j.finished_at,
      left(j.request->>'problem', 160) as problem, j.script->>'title' as title,
      j.request->>'length' as length, j.request->>'style' as style, j.request->>'narrator' as narrator,
      extract(epoch from (coalesce(j.finished_at, case when j.state in ('planning','rendering') then now() end) - coalesce(j.started_at, j.created_at)))::float8 as seconds,
      u.name, u.email, u.phone, coalesce(c.usd, 0) as usd, coalesce(c.calls, 0) as calls, coalesce(c.pending, 0) as pending,
      count(*) over()::int as total
    from render_jobs j join users u on u.id = j.user_id left join c on c.user_id = j.user_id and c.video_id = j.video_id
    where ${where} order by ${order} limit ${limit} offset ${(page - 1) * limit}`)).rows as Record<string, unknown>[];
  const [stats] = (await db().execute(sql`
    select count(*)::int as videos, count(*) filter (where j.state = 'done')::int as done, count(*) filter (where j.state = 'failed')::int as failed,
      coalesce(sum((select sum(cost) from video_costs c where c.user_id = j.user_id and c.video_id = j.video_id)), 0)::float8 as usd,
      (percentile_cont(0.5) within group (order by extract(epoch from (j.finished_at - coalesce(j.started_at, j.created_at)))) filter (where j.state = 'done' and j.finished_at is not null))::float8 as median_seconds,
      (avg(extract(epoch from (j.finished_at - coalesce(j.started_at, j.created_at)))) filter (where j.state = 'done' and j.finished_at is not null))::float8 as avg_seconds
    from render_jobs j join users u on u.id = j.user_id where ${where}`)).rows as { videos: number; done: number; failed: number; usd: number; median_seconds: number | null; avg_seconds: number | null }[];
  const errors = (await db().execute(sql`
    select left(regexp_replace(j.error, '\\s+', ' ', 'g'), 120) as error, count(*)::int as n, max(j.created_at) as last
    from render_jobs j join users u on u.id = j.user_id where ${where} and j.state = 'failed' and j.error is not null
    group by 1 order by n desc, last desc limit 8`)).rows as { error: string; n: number; last: string }[];
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
  return {
    total: Number(rows[0]?.total ?? 0), page, limit, stats, errors,
    videos: rows.map((r): VideoListRow => ({
      userId: r.user_id as string, videoId: r.video_id as string,
      user: { name: r.name as string | null, email: r.email as string | null, phone: r.phone as string | null },
      problem: r.problem as string | null, title: r.title as string | null, state: r.state as string, stage: r.stage as string,
      error: r.error as string | null, batchId: r.batch_id as string | null,
      length: r.length as string | null, style: r.style as string | null, narrator: r.narrator as string | null,
      createdAt: iso(r.created_at)!, startedAt: iso(r.started_at), finishedAt: iso(r.finished_at),
      seconds: r.seconds == null ? null : Number(r.seconds), usd: Number(r.usd), calls: Number(r.calls), pending: Number(r.pending),
    })),
  };
}

/** One generation job: request, timings, per-scene progress, error and the full cost ledger. */
export async function videoDetail(scope: AdminScope, userId: string, videoId: string) {
  await assertUserInScope(scope, userId);
  const [job] = await db().select().from(schema.renderJobs).where(and(eq(schema.renderJobs.userId, userId), eq(schema.renderJobs.videoId, videoId))).limit(1);
  if (!job) throw new AdminError("Video not found.", 404);
  const [user] = await db().select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, phone: schema.users.phone }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  const busy = job.state === "planning" || job.state === "rendering";
  const cost = await costSummary(userId, videoId, busy);
  const byModel: Record<string, { calls: number; usd: number }> = {};
  for (const e of cost.entries) {
    const m = (byModel[e.model] ??= { calls: 0, usd: 0 });
    m.calls++; m.usd += e.cost ?? 0;
  }
  return { job, user, cost, byModel: Object.entries(byModel).map(([model, v]) => ({ model, ...v })).sort((a, b) => b.usd - a.usd) };
}

/** Corpus charges are attributed to the user who made each call, including use of shared material. */
export async function corpusCostDetail(scope: AdminScope, userId: string, corpusId: string) {
  await assertUserInScope(scope, userId);
  if (!UUID.test(corpusId)) throw new AdminError("Material not found.", 404);
  const rows = await db().select().from(schema.videoCosts).where(and(
    eq(schema.videoCosts.userId, userId), eq(schema.videoCosts.videoId, `corpus:${corpusId}`), eq(schema.videoCosts.stage, "corpus"),
  )).orderBy(schema.videoCosts.at, schema.videoCosts.id);
  if (!rows.length) throw new AdminError("Material not found.", 404);
  const [corpus] = await db().select({ name: schema.corpora.name }).from(schema.corpora).where(eq(schema.corpora.id, corpusId)).limit(1);
  const files = await db().select({ id: schema.corpusFiles.id, name: schema.corpusFiles.name }).from(schema.corpusFiles).where(eq(schema.corpusFiles.corpusId, corpusId));
  return { name: corpus?.name ?? "Deleted material", files, rows };
}

/* ---------------- failed-video alerts ---------------- */

export type FailedVideoAlert = {
  userId: string; videoId: string; title: string; error: string | null; state: string; stuck: boolean;
  createdAt: string; updatedAt: string; user: { name: string | null; email: string | null; phone: string | null };
};

/**
 * Videos in scope that need an admin: failed, or silent for 10+ minutes while planning/rendering (a worker died).
 * Last 30 days, newest first, minus the ones an admin dismissed.
 */
export async function failedVideoAlerts(scope: AdminScope, limit = 8) {
  const cond = sql`${userInScope(scope, "u")} and j.alert_dismissed_at is null and j.created_at > now() - interval '30 days'
    and (j.state = 'failed' or (j.state in ('planning', 'rendering') and j.heartbeat_at < now() - interval '10 minutes'))`;
  const rows = (await db().execute(sql`
    select j.user_id, j.video_id, j.state, j.error, j.created_at, j.updated_at, u.name, u.email, u.phone,
      left(regexp_replace(coalesce(j.script->>'title', j.request->>'problem', j.video_id), '\\s+', ' ', 'g'), 120) as title,
      count(*) over()::int as total
    from render_jobs j join users u on u.id = j.user_id
    where ${cond} order by j.updated_at desc limit ${Math.min(Math.max(limit, 1), 100)}`)).rows as Record<string, unknown>[];
  return {
    total: Number(rows[0]?.total ?? 0),
    alerts: rows.map((r): FailedVideoAlert => ({
      userId: r.user_id as string, videoId: r.video_id as string, title: r.title as string, error: r.error as string | null,
      state: r.state as string, stuck: r.state !== "failed",
      createdAt: new Date(r.created_at as string).toISOString(), updatedAt: new Date(r.updated_at as string).toISOString(),
      user: { name: r.name as string | null, email: r.email as string | null, phone: r.phone as string | null },
    })),
  };
}

/** Resume a failed (or stuck) video for its owner. Doesn't use a credit; the owner is told in their inbox. */
export async function adminResumeVideo(actor: User, scope: AdminScope, userId: string, videoId: string, req: Request) {
  await assertUserInScope(scope, userId);
  try { await retryJob(userId, videoId); }
  catch (e) { throw new AdminError(e instanceof Error ? e.message : String(e), 409); }
  await notifyVideo(userId, videoId, "video_resumed", { delivered: true });
  await audit({ actorId: actor.id, action: "admin.video.resume", targetType: "video", targetId: `${userId}/${videoId}`, req });
}

/** Hide a failure from the dashboard alerts (e.g. the source was bad and resuming won't help). */
export async function dismissVideoAlert(actor: User, scope: AdminScope, userId: string, videoId: string, req: Request) {
  await assertUserInScope(scope, userId);
  const r = await db().update(schema.renderJobs).set({ alertDismissedAt: new Date() })
    .where(and(eq(schema.renderJobs.userId, userId), eq(schema.renderJobs.videoId, videoId))).returning({ v: schema.renderJobs.videoId });
  if (!r.length) throw new AdminError("Video not found.", 404);
  await audit({ actorId: actor.id, action: "admin.video.dismiss_alert", targetType: "video", targetId: `${userId}/${videoId}`, req });
}

/* ---------------- announcements ---------------- */

export const ANNOUNCEMENT_KINDS = ["update", "feature", "maintenance", "important"] as const;

export type AnnouncementRow = {
  id: number; kind: string; title: string; body: string | null; href: string | null;
  audience: "all" | "org" | "users"; roleFilter: "all" | "teacher" | "student"; orgId: string | null; orgName: string | null; users: { id: string; name: string | null; email: string | null; phone: string | null }[];
  startsAt: string; endsAt: string | null; createdAt: string; createdBy: string | null;
  reach: number; read: number; status: "scheduled" | "live" | "ended";
};

const dateOrNull = (v: unknown, label: string) => {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new AdminError(`${label} isn't a valid date.`);
  return d;
};

/** Send an announcement now or on a date: to everyone (platform admins), one organization, or listed users (by email or phone). */
export async function createAnnouncement(actor: User, scope: AdminScope, b: Record<string, unknown>, req: Request) {
  const title = typeof b.title === "string" ? b.title.trim() : "";
  if (!title || title.length > 120) throw new AdminError("Give the announcement a title of up to 120 characters.");
  const body = typeof b.body === "string" ? b.body.trim() : "";
  if (body.length > 2000) throw new AdminError("Keep the message under 2,000 characters.");
  const href = typeof b.href === "string" ? b.href.trim() : "";
  if (href && !/^\/(?!\/)\S*$/.test(href) && !/^https:\/\/\S+$/.test(href)) throw new AdminError("Links must be an app path like /lessons or a full https:// address.");
  const kind = (ANNOUNCEMENT_KINDS as readonly string[]).includes(String(b.kind)) ? String(b.kind) : "update";
  const startsAt = dateOrNull(b.startsAt, "Start date") ?? new Date();
  const endsAt = dateOrNull(b.endsAt, "End date");
  if (endsAt && endsAt <= startsAt) throw new AdminError("The end date must be after the start date.");
  if (endsAt && endsAt <= new Date()) throw new AdminError("The end date is already past.");

  let audience: "all" | "org" | "users";
  let orgId: string | null = null;
  let userIds: string[] | null = null;
  if (b.audience === "all") {
    requirePlatform(scope);
    audience = "all";
  } else if (b.audience === "org") {
    if (typeof b.orgId !== "string") throw new AdminError("Pick an organization.");
    assertOrgInScope(scope, b.orgId);
    const [org] = await db().select({ id: schema.organizations.id }).from(schema.organizations).where(eq(schema.organizations.id, b.orgId)).limit(1);
    if (!org) throw new AdminError("Organization not found.", 404);
    audience = "org"; orgId = org.id;
  } else if (b.audience === "users") {
    const raw = typeof b.contacts === "string" ? b.contacts : "";
    const parts = raw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) throw new AdminError("List at least one email or phone number.");
    if (parts.length > 500) throw new AdminError("Up to 500 people at a time.");
    const emails: string[] = [], phones: string[] = [], bad: string[] = [];
    for (const p of parts) {
      const e = normalizeEmail(p); if (e) { emails.push(e); continue; }
      const ph = normalizePhone(p); if (ph) { phones.push(ph); continue; }
      bad.push(p);
    }
    if (bad.length) throw new AdminError(`Not an email or phone: ${bad.slice(0, 5).join(", ")}`);
    const found = await db().select({ id: schema.users.id, email: schema.users.email, phone: schema.users.phone }).from(schema.users)
      .where(and(userInScope(scope), or(...(emails.length ? [inArray(schema.users.email, emails)] : []), ...(phones.length ? [inArray(schema.users.phone, phones)] : []))));
    const missing = [...emails.filter((e) => !found.some((u) => u.email === e)), ...phones.filter((p) => !found.some((u) => u.phone === p))];
    if (missing.length) throw new AdminError(`No account${missing.length === 1 ? "" : "s"} for: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""}`);
    audience = "users"; userIds = [...new Set(found.map((u) => u.id))];
  } else throw new AdminError("Choose who should see it.");
  const roleFilter = audience !== "users" && (b.roleFilter === "teacher" || b.roleFilter === "student") ? b.roleFilter : "all";

  const [row] = await db().insert(schema.announcements).values({
    kind, title, body: body || null, href: href || null, audience, roleFilter, orgId, userIds, startsAt, endsAt, createdBy: actor.id,
  }).returning({ id: schema.announcements.id });
  await audit({ actorId: actor.id, action: "admin.announcement.create", targetType: "announcement", targetId: String(row.id), orgId, meta: { audience, roleFilter, title, recipients: userIds?.length ?? null, startsAt, endsAt }, req });
  return row.id;
}

/** Announcements this admin can see: all for platform admins; for org admins, those to their orgs or that they sent. */
export async function listAnnouncements(scope: AdminScope, actorId: string) {
  const own = scope.platform ? sql`true` : sql`(a.created_by = ${actorId}::uuid or ${scope.orgIds.length ? sql`a.org_id in (${sql.join(scope.orgIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql`false`})`;
  const rows = (await db().execute(sql`
    select a.*, o.name as org_name, u.name as creator_name, u.email as creator_email,
      coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'email', x.email, 'phone', x.phone)) from users x where x.id = any(a.user_ids)), '[]') as users,
      case a.audience
        when 'all' then (select count(*) from users x where x.auth_provider <> 'lesson-invite' and x.status = 'active'
          and (a.role_filter = 'all' or (a.role_filter = 'student') = (x.role = 'student')))
        when 'org' then (select count(*) from org_members m join users x on x.id = m.user_id where m.org_id = a.org_id
          and (a.role_filter = 'all' or (a.role_filter = 'student') = (x.role = 'student')))
        else coalesce(cardinality(a.user_ids), 0) end::int as reach,
      (select count(*) from announcement_reads r where r.announcement_id = a.id and r.read_at is not null)::int as read
    from announcements a left join organizations o on o.id = a.org_id left join users u on u.id = a.created_by
    where ${own} order by a.starts_at desc limit 200`)).rows as Record<string, unknown>[];
  const now = Date.now();
  return rows.map((r): AnnouncementRow => {
    const startsAt = new Date(r.starts_at as string), endsAt = r.ends_at ? new Date(r.ends_at as string) : null;
    return {
      id: Number(r.id), kind: r.kind as string, title: r.title as string, body: r.body as string | null, href: r.href as string | null,
      audience: r.audience as AnnouncementRow["audience"], roleFilter: r.role_filter as AnnouncementRow["roleFilter"], orgId: r.org_id as string | null, orgName: r.org_name as string | null, users: r.users as AnnouncementRow["users"],
      startsAt: startsAt.toISOString(), endsAt: endsAt?.toISOString() ?? null, createdAt: new Date(r.created_at as string).toISOString(),
      createdBy: (r.creator_name as string | null) || (r.creator_email as string | null),
      reach: r.reach as number, read: r.read as number,
      status: startsAt.getTime() > now ? "scheduled" : endsAt && endsAt.getTime() <= now ? "ended" : "live",
    };
  });
}

async function assertAnnouncementInScope(scope: AdminScope, actorId: string, id: number) {
  const [a] = await db().select().from(schema.announcements).where(eq(schema.announcements.id, id)).limit(1);
  if (!a) throw new AdminError("Announcement not found.", 404);
  if (!scope.platform && a.createdBy !== actorId && !(a.orgId && scope.orgIds.includes(a.orgId))) throw new AdminError("Announcement not found.", 404);
  return a;
}

/** End now (hides it from everyone's bell) or delete outright. */
export async function endAnnouncement(actor: User, scope: AdminScope, id: number, req: Request, remove = false) {
  const a = await assertAnnouncementInScope(scope, actor.id, id);
  if (remove) await db().delete(schema.announcements).where(eq(schema.announcements.id, id));
  else await db().update(schema.announcements).set({ endsAt: new Date() }).where(eq(schema.announcements.id, id));
  await audit({ actorId: actor.id, action: remove ? "admin.announcement.delete" : "admin.announcement.end", targetType: "announcement", targetId: String(id), orgId: a.orgId, req });
}
