/** Shared Postgres pool + Drizzle client (web and worker). One pool per process, reused across hot reloads. */
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import { env } from "../env";
import * as schema from "./schema";

export { schema };
type G = { __nbPool?: Pool; __nbDb?: NodePgDatabase<typeof schema> };
const g = globalThis as G;

export function pool(): Pool {
  if (!g.__nbPool) {
    const url = env().DATABASE_URL;
    g.__nbPool = new Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX ?? 10),
      ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined,
    });
    g.__nbPool.on("error", (e) => console.error("[db] idle client error", e.message));
  }
  return g.__nbPool;
}

export function db(): NodePgDatabase<typeof schema> {
  if (!g.__nbDb) g.__nbDb = drizzle(pool(), { schema });
  return g.__nbDb;
}

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

const LOCK_WAIT_MAX = 30_000;

/**
 * Serialize short state transitions on one key across every web and worker process (Postgres advisory lock,
 * held on a dedicated connection for the duration of `action`). Replaces the old SQLite job_operations table.
 */
export async function withLock<T>(key: string, action: () => Promise<T>, wait = false): Promise<T> {
  const client: PoolClient = await pool().connect();
  const started = Date.now();
  try {
    while (true) {
      const r = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS ok", [key]);
      if (r.rows[0]?.ok) break;
      if (!wait || Date.now() - started > LOCK_WAIT_MAX) throw new Error("Another operation is in progress.");
      await new Promise((res) => setTimeout(res, 50));
    }
    try { return await action(); }
    finally { await client.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [key]).catch(() => {}); }
  } finally { client.release(); }
}
