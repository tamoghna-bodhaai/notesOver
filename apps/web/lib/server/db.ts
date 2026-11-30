/**
 * Persistent app database: SQLite at <data>/notesover.db (node:sqlite, no extra deps).
 * Collections (materials, problems, videos, threads) are stored one row per record; singletons
 * (voice, settings, flags) live in `kv`. The browser keeps only a cache; this is the source of truth.
 */
import path from "node:path";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { DATA } from "./paths";

export const COLLECTIONS = ["materials", "problems", "videos", "threads"] as const;
type Snapshot = Record<string, unknown>;

let db: DatabaseSync | null = null;
function open() {
  if (db) return db;
  mkdirSync(DATA, { recursive: true });
  db = new DatabaseSync(path.join(DATA, "notesover.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL, id TEXT NOT NULL, pos INTEGER NOT NULL, json TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (kind, id));
    CREATE TABLE IF NOT EXISTS job_operations (id TEXT PRIMARY KEY, pid INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL);
  `);
  return db;
}

/** Whole saved state, or null if nothing has been saved yet. */
export function loadSnapshot(): Snapshot | null {
  const d = open();
  const kv = d.prepare("SELECT key, json FROM kv").all() as { key: string; json: string }[];
  const rows = d.prepare("SELECT kind, json FROM records ORDER BY kind, pos").all() as { kind: string; json: string }[];
  if (!kv.length && !rows.length) return null;
  const out: Snapshot = {};
  for (const c of COLLECTIONS) out[c] = [];
  for (const r of rows) (out[r.kind] as unknown[] | undefined)?.push(JSON.parse(r.json));
  for (const r of kv) out[r.key] = JSON.parse(r.json);
  return out;
}

const object = (v: unknown): v is Snapshot => Boolean(v && typeof v === "object" && !Array.isArray(v));
const hasId = (v: unknown): v is Snapshot & { id: string } => object(v) && typeof v.id === "string";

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

export function clearSnapshot() {
  open().exec("BEGIN IMMEDIATE; DELETE FROM kv; DELETE FROM records; COMMIT;");
}

/** Serialize short job state transitions across request handlers and server processes. */
export async function withJobOperation<T>(id: string, action: () => Promise<T>, wait = false): Promise<T> {
  const d = open();
  while (true) {
    d.exec("BEGIN IMMEDIATE");
    try {
    const holder = d.prepare("SELECT pid FROM job_operations WHERE id=?").get(id);
    if (holder) {
      let alive = true;
      try { process.kill(Number(holder.pid), 0); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") alive = false; }
      if (alive) {
        if (!wait) throw new Error("Another operation is in progress.");
        d.exec("ROLLBACK");
        await new Promise((r) => setTimeout(r, 50));
        continue;
      }
    }
    d.prepare("INSERT OR REPLACE INTO job_operations VALUES (?, ?)").run(id, process.pid);
    d.exec("COMMIT");
    break;
    } catch (error) {
    d.exec("ROLLBACK");
    throw error;
    }
  }
  try { return await action(); }
  finally { d.prepare("DELETE FROM job_operations WHERE id=? AND pid=?").run(id, process.pid); }
}

/** Replace the saved state. Only changed rows are written; records missing from the snapshot are deleted. */
export function saveSnapshot(base: Snapshot | null, next: Snapshot) {
  const d = open();
  const now = Date.now();
  const getRow = d.prepare("SELECT json, pos FROM records WHERE kind = ? AND id = ?");
  const upsert = d.prepare("INSERT INTO records (kind, id, pos, json, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET pos = excluded.pos, json = excluded.json, updated_at = excluded.updated_at");
  const ids = d.prepare("SELECT id FROM records WHERE kind = ?");
  const del = d.prepare("DELETE FROM records WHERE kind = ? AND id = ?");
  const getKv = d.prepare("SELECT json FROM kv WHERE key = ?");
  const putKv = d.prepare("INSERT INTO kv (key, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at");
  d.exec("BEGIN IMMEDIATE");
  try {
    const snap = mergeEdits(base ?? {}, next, loadSnapshot() ?? {}) as Snapshot;
    for (const [key, val] of Object.entries(snap)) {
      if ((COLLECTIONS as readonly string[]).includes(key)) {
        if (!Array.isArray(val)) continue;
        const keep = new Set<string>();
        val.forEach((rec, pos) => {
          const id = (rec as { id?: unknown })?.id;
          if (typeof id !== "string") return;
          keep.add(id);
          const json = JSON.stringify(rec);
          const cur = getRow.get(key, id) as { json: string; pos: number } | undefined;
          if (!cur || cur.json !== json || cur.pos !== pos) upsert.run(key, id, pos, json, now);
        });
        for (const r of ids.all(key) as { id: string }[]) if (!keep.has(r.id)) del.run(key, r.id);
      } else if (val !== undefined) {
        const json = JSON.stringify(val);
        if ((getKv.get(key) as { json: string } | undefined)?.json !== json) putKv.run(key, json, now);
      }
    }
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
