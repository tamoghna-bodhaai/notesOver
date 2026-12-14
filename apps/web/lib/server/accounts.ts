/**
 * Turning a verified identity (Clerk, or the local dev login) into an account.
 *  1. Known identity → that user. Otherwise match an existing user by verified email or phone.
 *  2. New people need an open invite for their email/phone, a PLATFORM_ADMINS entry, or SIGNUP_MODE=open.
 *  3. Pending invites are accepted on every sign-in (joining that organization with the invited role).
 *  4. Someone who joins without an invite gets a personal workspace they own.
 */
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { claimInvite, ClaimError, inviteAllowsSignup } from "./lessonInvites";
import { db, schema } from "./db";
import { env } from "./env";
import { audit } from "./audit";

export type Identity = { provider: "clerk" | "dev"; subject: string; legacyFirebaseUid?: string; method: string; email: string | null; phone: string | null; name: string | null; avatarUrl: string | null };

export class SignInError extends Error { constructor(msg: string, public status = 403) { super(msg); } }

const ROLES = new Set(["owner", "admin", "teacher", "student"]);

export function normalizePhone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let p = v.replace(/[\s()-]/g, "");
  if (/^\d{10}$/.test(p)) p = "+91" + p; // bare Indian mobile number
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : null;
}

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200 ? e : null;
}

function isPlatformAdmin(id: Identity) {
  const list = env().PLATFORM_ADMINS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return (id.email && list.includes(id.email)) || (id.phone && list.includes(id.phone.toLowerCase()));
}

function openInvites(id: Identity) {
  const i = schema.invites;
  const who = [id.email ? eq(i.email, id.email) : undefined, id.phone ? eq(i.phone, id.phone) : undefined].filter(Boolean);
  if (!who.length) return null;
  return and(or(...who), isNull(i.acceptedAt), isNull(i.revokedAt), gt(i.expiresAt, new Date()));
}

/** `claimToken`: a student invite token carried from /l/<token> through sign-in (nb_claim cookie). */
export async function signInWithIdentity(id: Identity, req: Request, claimToken: string | null = null) {
  const u = schema.users;
  return db().transaction(async (tx) => {
    let [user] = await tx.select().from(u).where(and(eq(u.authProvider, id.provider), eq(u.authSubject, id.subject))).limit(1).for("update");
    if (!user && id.provider === "clerk" && id.legacyFirebaseUid) {
      [user] = await tx.select().from(u)
        .where(and(eq(u.authProvider, "firebase"), eq(u.authSubject, id.legacyFirebaseUid)))
        .limit(1).for("update");
    }
    if (!user) {
      const match = [id.email ? eq(u.email, id.email) : undefined, id.phone ? eq(u.phone, id.phone) : undefined].filter(Boolean);
      if (match.length) {
        const matches = await tx.select().from(u)
          .where(and(or(...match), sql`${u.authProvider} <> 'lesson-invite'`))
          .orderBy(u.id).limit(id.provider === "clerk" ? 2 : 1).for("update");
        [user] = matches;
        if (id.provider === "clerk" && (matches.length > 1 || (user?.authProvider === "clerk" && user.authSubject !== id.subject))) {
          throw new SignInError("This email or phone number is linked to another account. Contact your administrator.");
        }
      }
    }
    const inviteWhere = openInvites(id);
    const pending = inviteWhere ? await tx.select().from(schema.invites).where(inviteWhere) : [];
    const admin = isPlatformAdmin(id);
    let created = false;

    if (!user) {
      const invitedStudent = await inviteAllowsSignup(tx, claimToken);
      if (!pending.length && !admin && !invitedStudent && env().SIGNUP_MODE !== "open") {
        throw new SignInError("xplAIn is invite-only for now. Ask your school admin to invite this email or phone number.");
      }
      const studentOnly = invitedStudent || (pending.length > 0 && pending.every((p) => p.role === "student"));
      [user] = await tx.insert(u).values({
        email: id.email, phone: id.phone, name: id.name, avatarUrl: id.avatarUrl,
        authProvider: id.provider, authSubject: id.subject, role: studentOnly ? "student" : "teacher",
        platformRole: admin ? "admin" : null,
      }).returning();
      created = true;
    } else {
      if (user.status !== "active") throw new SignInError("This account is suspended. Contact your administrator.");
      const linkIdentity = id.provider === "clerk" || !user.authSubject;
      await tx.update(u).set({
        authProvider: linkIdentity ? id.provider : user.authProvider,
        authSubject: linkIdentity ? id.subject : user.authSubject,
        email: user.email ?? id.email, phone: user.phone ?? id.phone,
        name: user.name ?? id.name, avatarUrl: user.avatarUrl ?? id.avatarUrl,
        platformRole: admin ? "admin" : user.platformRole,
        isDemo: false, updatedAt: new Date(),
      }).where(eq(u.id, user.id));
    }

    for (const inv of pending) {
      let role = ROLES.has(inv.role) ? inv.role : "teacher";
      // A "personal" invite carries an empty personal workspace: the invitee becomes its owner.
      const [org] = await tx.select({ kind: schema.organizations.kind }).from(schema.organizations).where(eq(schema.organizations.id, inv.orgId)).limit(1);
      if (org?.kind === "personal") {
        role = "owner";
        const label = user.name || id.name || id.email?.split("@")[0] || "My";
        await tx.update(schema.organizations).set({ name: `${label}'s workspace`, createdBy: user.id, updatedAt: new Date() }).where(eq(schema.organizations.id, inv.orgId));
      }
      await tx.insert(schema.orgMembers).values({ orgId: inv.orgId, userId: user.id, role })
        .onConflictDoUpdate({ target: [schema.orgMembers.orgId, schema.orgMembers.userId], set: { role } });
      await tx.update(schema.invites).set({ acceptedAt: new Date(), acceptedBy: user.id }).where(eq(schema.invites.id, inv.id));
    }
    let claimed: string | null = null;
    if (claimToken) {
      try { claimed = (await claimInvite(tx, user.id, claimToken)).lessonId; }
      catch (e) { if (!(e instanceof ClaimError)) throw e; } // stale link or teacher account: sign in without claiming
    }
    const [member] = await tx.select().from(schema.orgMembers).where(eq(schema.orgMembers.userId, user.id)).limit(1);
    if (!member) {
      const label = id.name || id.email?.split("@")[0] || "My";
      const [org] = await tx.insert(schema.organizations).values({ name: `${label}'s workspace`, kind: "personal", createdBy: user.id }).returning();
      await tx.insert(schema.orgMembers).values({ orgId: org.id, userId: user.id, role: "owner" });
    }
    return { userId: user.id, created, needsProfile: !user.profileCompletedAt, joined: pending.map((p) => p.orgId), claimed };
  }).then(async (r) => {
    await audit({ actorId: r.userId, action: r.created ? "auth.sign_up" : "auth.sign_in", targetType: "user", targetId: r.userId, meta: { method: id.method, joined: r.joined }, req });
    return r;
  });
}
