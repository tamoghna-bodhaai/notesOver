/**
 * Original uploads, kept so extraction can resume (or be retried) after a reload and so the review
 * screen can show the original. Held in memory for this tab and mirrored to IndexedDB.
 */
const mem = new Map<string, File>();
const DB = "notesover-files", STORE = "files";

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<unknown> {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const q = fn(t.objectStore(STORE));
    t.oncomplete = () => res(q ? q.result : undefined);
    t.onerror = () => rej(t.error);
  });
}

export function putSourceFile(id: string, file: File) {
  mem.set(id, file);
  // Store name/type alongside the bytes: some browsers lose File metadata in IndexedDB.
  void tx("readwrite", (s) => { s.put({ name: file.name, type: file.type, blob: file }, id); }).catch(() => {});
}

export function peekSourceFile(id: string): File | undefined {
  return mem.get(id);
}

export async function getSourceFile(id: string): Promise<File | undefined> {
  const hit = mem.get(id);
  if (hit) return hit;
  try {
    const rec = (await tx("readonly", (s) => s.get(id))) as { name: string; type: string; blob: Blob } | undefined;
    if (!rec) return undefined;
    const file = new File([rec.blob], rec.name, { type: rec.type });
    mem.set(id, file);
    return file;
  } catch { return undefined; }
}

export function deleteSourceFile(id: string) {
  mem.delete(id);
  void tx("readwrite", (s) => { s.delete(id); }).catch(() => {});
}

export function clearSourceFiles() {
  mem.clear();
  void tx("readwrite", (s) => { s.clear(); }).catch(() => {});
}
