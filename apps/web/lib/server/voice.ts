import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { withJobOperation } from "./db";
import { DATA, VIDEOS_DIR, VOICE_DIR } from "./paths";

/** Keep validation, reference building and erasure from interleaving on shared voice files. */
export async function changeVoice(action: () => Promise<Response>) {
  try { return await withJobOperation(":voice", action); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message, reason: message, ok: false }, { status: message === "Another operation is in progress." ? 409 : 500 });
  }
}

export async function stageTake(file: File, ext: string, action: (staged: string) => Promise<Response>) {
  await mkdir(DATA, { recursive: true });
  const dir = await mkdtemp(path.join(DATA, ".voice-"));
  const staged = path.join(dir, `take.${ext}`);
  try {
    await writeFile(staged, Buffer.from(await file.arrayBuffer()));
    return await action(staged);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export async function publishTake(staged: string, dir: string, id: string, ext: string) {
  await mkdir(dir, { recursive: true });
  const name = `${id}.${ext}`;
  await rename(staged, path.join(dir, name));
  for (const f of await readdir(dir)) {
    if (f !== name && f.startsWith(id + ".")) await rm(path.join(dir, f));
  }
  return name;
}

export async function purgeVoice() {
  await rm(VOICE_DIR, { recursive: true, force: true });
  const dirs = await readdir(VIDEOS_DIR, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  for (const dir of dirs) if (dir.isDirectory()) {
    await rm(path.join(VIDEOS_DIR, dir.name, "voice.mp3"), { force: true });
  }
  // A prior server crash may have left an unpublished take behind.
  for (const entry of await readdir(DATA, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith(".voice-")) await rm(path.join(DATA, entry.name), { recursive: true, force: true });
  }
}
