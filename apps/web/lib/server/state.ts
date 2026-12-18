import { removeRecordings } from "./tutorAudio";
/**
 * The browser's app state, stored relationally per user: materials, problems, threads and videos are one row
 * each (typed columns for querying + the full record as jsonb); singletons (settings, voice, flags) live in
 * user_state. The client syncs edits as {base, state}; independent edits from several tabs are merged.
 */
import { and, eq, sql } from "drizzle-orm";
import { db, schema, type Tx } from "./db";

type Snapshot = Record<string, unknown>;
type Rec = Snapshot & { id: string };
export const COLLECTIONS = ["materials", "problems", "videos", "threads"] as const;
type Collection = (typeof COLLECTIONS)[number];

const tables = { materials: schema.materials, problems: schema.problems, threads: schema.threads, videos: schema.videos };
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);

/** Typed columns derived from a record, alongside the raw jsonb. */
function columns(kind: Collection, r: Rec) {
  switch (kind) {
    case "materials": return { name: str(r.name), kind: str(r.kind, "text"), status: str(r.status, "ready") };
    case "problems": return { materialId: str(r.materialId) || null, text: str(r.text) };
    case "threads": return { title: str(r.title) };
    case "videos": return { problemId: str(r.problemId) || null, title: str(r.title), status: str(r.status, "queued") };
  }
}

async function read(q: Tx | ReturnType<typeof db>, userId: string): Promise<Snapshot | null> {
  const out: Snapshot = {};
  let any = false;
  for (const kind of COLLECTIONS) {
    const t = tables[kind];
    const rows = await q.select({ data: t.data }).from(t).where(eq(t.userId, userId)).orderBy(t.pos);
    out[kind] = rows.map((r) => r.data);
    any ||= rows.length > 0;
  }
  const kv = await q.select().from(schema.userState).where(eq(schema.userState.userId, userId));
  for (const r of kv) out[r.key] = r.data;
  return any || kv.length ? out : null;
}

export function loadSnapshot(userId: string) { return read(db(), userId); }

export async function clearSnapshot(userId: string) {
  const removed = await db().transaction(async (tx) => {
    for (const kind of COLLECTIONS) await tx.delete(tables[kind]).where(eq(tables[kind].userId, userId));
    await tx.delete(schema.userState).where(eq(schema.userState.userId, userId));
    const chats = await tx.delete(schema.tutorChats).where(eq(schema.tutorChats.userId, userId)).returning();
    return chats;
  });
  await removeRecordings(removed);
}

const object = (v: unknown): v is Snapshot => Boolean(v && typeof v === "object" && !Array.isArray(v));
const hasId = (v: unknown): v is Rec => object(v) && typeof v.id === "string";

/** Apply a client's edits to the latest snapshot. Independent record/field edits commute. */
function mergeEdits(base: unknown, next: unknown, current: unknown): unknown {
  if (JSON.stringify(base) === JSON.stringify(next)) return current;
  if (current === undefined && base !== undefined) return undefined; // a different tab deleted this record
  if (Array.isArray(next) && Array.isArray(current) && (base == null || Array.isArray(base))) {
    const before: unknown[] = base ?? [];
    if (before.every(hasId) && next.every(hasId) && current.every(hasId)) {
      const prior = new Map(before.map((v) => [v.id, v]));
      const latest = new Map(current.map((v) => [v.id, v]));
      const ours = new Set(next.map((v) => v.id));
      const merged = next.map((v) => mergeEdits(prior.get(v.id), v, latest.get(v.id))).filter((v) => v !== undefined);
      return [...merged, ...current.filter((v) => !prior.has(v.id) && !ours.has(v.id))];
    }
  }
  if (object(next) && object(current) && (base == null || object(base))) {
    const prior = base ?? {};
    const merged = { ...current };
    for (const key of new Set([...Object.keys(prior), ...Object.keys(next)])) {
      if (!Object.prototype.hasOwnProperty.call(next, key)) delete merged[key];
      else {
        const v = mergeEdits(prior[key], next[key], current[key]);
        if (v !== undefined) merged[key] = v;
      }
    }
    return merged;
  }
  return next;
}

const MAX_KEY = 64;

/** Merge and write a client snapshot. Only changed rows are written; records missing from it are deleted. */
export async function saveSnapshot(userId: string, base: Snapshot | null, next: Snapshot) {
  await db().transaction(async (tx) => {
    // Serialize saves per user (several tabs) for the length of this transaction.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"state:" + userId}, 0))`);
    const current = (await read(tx, userId)) ?? {};
    const snap = mergeEdits(base ?? {}, next, current) as Snapshot;
    const now = new Date();
    for (const [key, val] of Object.entries(snap)) {
      if ((COLLECTIONS as readonly string[]).includes(key)) {
        if (!Array.isArray(val)) continue;
        const kind = key as Collection;
        const t = tables[kind];
        const prev = new Map(((current[kind] as Rec[] | undefined) ?? []).map((r, pos) => [r.id, { json: JSON.stringify(r), pos }]));
        const keep = new Set<string>();
        for (const [pos, rec] of val.entries()) {
          if (!hasId(rec) || rec.id.length > MAX_KEY) continue;
          keep.add(rec.id);
          const was = prev.get(rec.id);
          if (was && was.json === JSON.stringify(rec) && was.pos === pos) continue;
          const row = { userId, id: rec.id, pos, data: rec, updatedAt: now, ...columns(kind, rec) };
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await tx.insert(t).values(row as any).onConflictDoUpdate({ target: [t.userId, t.id], set: row as any });
        }
        for (const id of prev.keys()) if (!keep.has(id)) await tx.delete(t).where(and(eq(t.userId, userId), eq(t.id, id)));
      } else if (val !== undefined && key.length <= MAX_KEY) {
        if (JSON.stringify(current[key]) === JSON.stringify(val)) continue;
        const data = val === null ? sql`'null'::jsonb` : val;
        await tx.insert(schema.userState).values({ userId, key, data, updatedAt: now })
          .onConflictDoUpdate({ target: [schema.userState.userId, schema.userState.key], set: { data, updatedAt: now } });
      }
    }
    // Keys the merged snapshot dropped (rare: the client deleted a singleton).
    for (const key of Object.keys(current)) {
      if (!(COLLECTIONS as readonly string[]).includes(key) && !(key in snap)) {
        await tx.delete(schema.userState).where(and(eq(schema.userState.userId, userId), eq(schema.userState.key, key)));
      }
    }
  });
}
