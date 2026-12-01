/** Per-user voice profile: clips, uploads, reference and preview in object storage; metadata in Postgres. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, schema, withLock } from "./db";
import * as storage from "./storage";

export type VoiceProfile = typeof schema.voiceProfiles.$inferSelect;

export async function getProfile(userId: string): Promise<VoiceProfile | null> {
  const [row] = await db().select().from(schema.voiceProfiles).where(eq(schema.voiceProfiles.userId, userId)).limit(1);
  return row ?? null;
}

export async function saveProfile(userId: string, set: Partial<typeof schema.voiceProfiles.$inferInsert>) {
  const values = { ...set, userId, updatedAt: new Date() };
  await db().insert(schema.voiceProfiles).values(values).onConflictDoUpdate({ target: schema.voiceProfiles.userId, set: values });
}

/** Keep validation, reference building and erasure from interleaving for one user. */
export async function changeVoice(userId: string, action: () => Promise<Response>) {
  try { return await withLock(`voice:${userId}`, action); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message, reason: message, ok: false }, { status: message === "Another operation is in progress." ? 409 : 500 });
  }
}

/** Write an upload to a private temp file for ffmpeg checks; removed afterwards. */
export async function stageTake(file: File, ext: string, action: (staged: string) => Promise<Response>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "notesover-voice-"));
  const staged = path.join(dir, `take.${ext}`);
  try {
    await writeFile(staged, Buffer.from(await file.arrayBuffer()));
    return await action(staged);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export async function tempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "notesover-"));
  try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

/** Erase every recording, upload, reference and preview, plus the per-video reference copies. */
export async function purgeVoice(userId: string) {
  await storage.removePrefix(storage.keys.voiceDir(userId));
  const copies = (await storage.list(`users/${userId}/videos/`)).filter((k) => k.endsWith("/voice.mp3"));
  await storage.remove(...copies);
  await db().delete(schema.voiceClips).where(eq(schema.voiceClips.userId, userId));
  await db().delete(schema.voiceProfiles).where(eq(schema.voiceProfiles.userId, userId));
}
