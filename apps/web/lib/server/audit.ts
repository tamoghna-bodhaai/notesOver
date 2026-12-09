/** Append-only audit trail for sign-ins and admin actions. Never throws: auditing must not break the action. */
import { db, schema } from "./db";
import { clientIp } from "./auth";

export type AuditInput = { actorId: string | null; action: string; targetType?: string; targetId?: string; orgId?: string | null; meta?: Record<string, unknown>; req?: Request };

export async function audit(e: AuditInput) {
  await db().insert(schema.auditEvents).values({
    actorId: e.actorId, action: e.action, targetType: e.targetType ?? null, targetId: e.targetId ?? null,
    orgId: e.orgId ?? null, ip: e.req ? clientIp(e.req) : null, meta: e.meta ?? null,
  }).catch((err) => console.warn("[audit] couldn't record", e.action, err instanceof Error ? err.message : err));
}
