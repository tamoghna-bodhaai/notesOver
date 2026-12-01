/**
 * One-time import of the pre-Postgres local data (data/notesover.db + data/videos/* + data/voice/*) into the
 * demo user. Idempotent: rows are upserted by their original ids and files are overwritten in place.
 * usage: npm run db:import-legacy [-- /path/to/data]
 */
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ensureDemoUser } from "../lib/server/auth";
import { db, pool, schema } from "../lib/server/db";
import { saveSnapshot } from "../lib/server/state";
import * as storage from "../lib/server/storage";
import { sql } from "drizzle-orm";

const DATA = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "..", "..", "..", "data"));
const json = async <T,>(f: string): Promise<T | null> => { try { return JSON.parse(await readFile(f, "utf8")) as T; } catch { return null; } };
const safe = (id: string) => /^[a-z0-9_-]{1,40}$/i.test(id);

const user = await ensureDemoUser();
const uid = user.id;
console.log(`[import] from ${DATA} into ${user.email}`);

/* 1. App state snapshot */
const dbFile = path.join(DATA, "notesover.db");
if (existsSync(dbFile)) {
  const lite = new DatabaseSync(dbFile, { readOnly: true });
  const snap: Record<string, unknown> = { materials: [], problems: [], videos: [], threads: [] };
  for (const r of lite.prepare("SELECT kind, json FROM records ORDER BY kind, pos").all() as { kind: string; json: string }[]) {
    (snap[r.kind] as unknown[] | undefined)?.push(JSON.parse(r.json));
  }
  for (const r of lite.prepare("SELECT key, json FROM kv").all() as { key: string; json: string }[]) snap[r.key] = JSON.parse(r.json);
  lite.close();
  await saveSnapshot(uid, null, snap);
  console.log(`[import] state: ${(snap.materials as unknown[]).length} materials, ${(snap.problems as unknown[]).length} problems, ${(snap.videos as unknown[]).length} videos, ${(snap.threads as unknown[]).length} chats`);
} else console.log("[import] no notesover.db, skipping state");

/* 2. Voice */
const VOICE = path.join(DATA, "voice");
if (existsSync(VOICE)) {
  const meta = (await json<{ source?: string; consent?: { kind: string; at: number }; uploadFile?: string; builtAt?: number }>(path.join(VOICE, "meta.json"))) ?? {};
  const set: Partial<typeof schema.voiceProfiles.$inferInsert> = {
    source: meta.source ?? null, consentKind: meta.consent?.kind ?? null, consentAt: meta.consent ? new Date(meta.consent.at) : null,
    builtAt: meta.builtAt ? new Date(meta.builtAt) : null,
  };
  if (existsSync(path.join(VOICE, "reference.mp3"))) { await storage.putFile(storage.keys.reference(uid), path.join(VOICE, "reference.mp3"), "audio/mpeg"); set.referenceKey = storage.keys.reference(uid); }
  if (existsSync(path.join(VOICE, "preview.mp3"))) { await storage.putFile(storage.keys.preview(uid), path.join(VOICE, "preview.mp3"), "audio/mpeg"); set.previewKey = storage.keys.preview(uid); }
  if (meta.uploadFile && existsSync(path.join(VOICE, meta.uploadFile))) {
    const k = storage.keys.voiceUpload(uid, path.extname(meta.uploadFile).slice(1) || "mp3");
    await storage.putFile(k, path.join(VOICE, meta.uploadFile)); set.uploadKey = k;
  }
  const values = { ...set, userId: uid, updatedAt: new Date() };
  await db().insert(schema.voiceProfiles).values(values).onConflictDoUpdate({ target: schema.voiceProfiles.userId, set: values });
  const clipsDir = path.join(VOICE, "clips");
  let n = 0;
  for (const f of existsSync(clipsDir) ? await readdir(clipsDir) : []) {
    const promptId = f.replace(/\.\w+$/, ""), ext = path.extname(f).slice(1) || "webm";
    if (!safe(promptId)) continue;
    const key = storage.keys.clip(uid, promptId, ext);
    await storage.putFile(key, path.join(clipsDir, f));
    const row = { userId: uid, promptId, storageKey: key };
    await db().insert(schema.voiceClips).values(row).onConflictDoUpdate({ target: [schema.voiceClips.userId, schema.voiceClips.promptId], set: row });
    n++;
  }
  console.log(`[import] voice: reference=${!!set.referenceKey} preview=${!!set.previewKey} clips=${n}`);
}

/* 3. Video jobs */
const VIDEOS = path.join(DATA, "videos");
for (const id of existsSync(VIDEOS) ? await readdir(VIDEOS) : []) {
  if (!safe(id)) continue;
  const dir = path.join(VIDEOS, id);
  const request = await json<Record<string, unknown>>(path.join(dir, "request.json"));
  if (!request?.problem) { console.log(`[import] skip ${id}: no request.json`); continue; }
  const script = await json(path.join(dir, "script.json"));
  const problem = await json(path.join(dir, "problem.json"));
  const progress = await json<{ stage?: string; error?: string }>(path.join(dir, "progress.json"));
  const status = await json<{ stage?: string; error?: string; paused?: boolean }>(path.join(dir, "status.json"));
  const hasFinal = existsSync(path.join(dir, "final.mp4"));
  let finalKey: string | null = null;
  if (hasFinal) { finalKey = storage.keys.final(uid, id); await storage.putFile(finalKey, path.join(dir, "final.mp4"), "video/mp4"); }
  let voice: unknown = null;
  const preset = await json(path.join(dir, "voice.json"));
  if (preset) voice = { kind: "preset", ...(preset as object) };
  else if (existsSync(path.join(dir, "voice.mp3"))) { const k = storage.keys.jobVoice(uid, id); await storage.putFile(k, path.join(dir, "voice.mp3"), "audio/mpeg"); voice = { kind: "clone", key: k }; }
  const done = hasFinal && (progress?.stage === "done" || status?.stage === "done");
  const state = done ? "done" : status?.stage === "review" ? "review" : status?.paused ? "paused" : "failed";
  const row = {
    userId: uid, videoId: id, state, stage: done ? "done" : (status?.stage === "review" ? "review" : progress?.stage ?? status?.stage ?? "planning"),
    error: done || state !== "failed" ? null : (progress?.error ?? status?.error ?? "Imported from an earlier version. Retry to resume."),
    request, voice, problem, script, progress, finalKey, updatedAt: new Date(),
  };
  await db().insert(schema.renderJobs).values(row).onConflictDoUpdate({ target: [schema.renderJobs.userId, schema.renderJobs.videoId], set: row });
  // Cost ledger
  const text = await readFile(path.join(dir, "costs.jsonl"), "utf8").catch(() => "");
  const lines = text.split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  await db().delete(schema.videoCosts).where(sql`${schema.videoCosts.userId} = ${uid} AND ${schema.videoCosts.videoId} = ${id}`);
  if (lines.length) {
    await db().insert(schema.videoCosts).values(lines.map(({ at, stage, kind, model, cost, gen_id, tries, ...meta }) => ({
      userId: uid, videoId: id, at: Number(at) || 0, stage: String(stage ?? ""), kind: String(kind ?? "llm"), model: String(model ?? ""),
      cost: typeof cost === "number" ? cost : null, genId: gen_id ?? null, tries: Number(tries) || 0,
      meta: { ...meta, src: ["script", "tutor"].includes(String(stage)) ? "web" : "pipeline" },
    })));
  }
  console.log(`[import] video ${id}: ${state}${finalKey ? " (video uploaded)" : ""}, ${lines.length} cost rows`);
}

console.log("[import] done");
await pool().end();
