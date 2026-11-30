/** Local storage layout. The Next server runs from apps/web; data lives at <repo>/data (gitignored). */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";

export const REPO = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "../..");
export const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(REPO, "data");
export const VOICE_DIR = path.join(DATA, "voice");
export const CLIPS_DIR = path.join(VOICE_DIR, "clips");
export const VIDEOS_DIR = path.join(DATA, "videos");
export const WORKER_DIR = path.join(REPO, "services", "worker");

export const REFERENCE = path.join(VOICE_DIR, "reference.mp3");
export const PREVIEW = path.join(VOICE_DIR, "preview.mp3");
export const VOICE_META = path.join(VOICE_DIR, "meta.json");

/** Ids come from the browser: only allow short safe tokens so they can't escape the data dir. */
export function safeId(id: unknown): string | null {
  return typeof id === "string" && /^[a-z0-9_-]{1,40}$/i.test(id) ? id : null;
}

export async function readJSON<T>(file: string): Promise<T | null> {
  try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { return null; }
}

export async function writeJSON(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

export type VoiceMeta = { source?: "clips" | "upload"; consent?: { kind: "spoken" | "attested"; at: number }; uploadFile?: string; builtAt?: number };
