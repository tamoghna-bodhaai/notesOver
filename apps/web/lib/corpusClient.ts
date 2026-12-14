"use client";
/** Browser side of Textbooks & notes: fetch helpers and the list hook. */
import { useCallback, useEffect, useState } from "react";
import { api } from "./brandClient";
import { CORPUS_FILE_BYTES, type CorpusDetail, type CorpusStyle, type CorpusSummary } from "./corpus";

export type CorpusDetails = { name: string; board: string | null; grade: number | null; subject: string | null };
export const corpusApi = {
  list: () => api<{ corpora: CorpusSummary[] }>("/api/corpora").then((r) => r.corpora),
  get: (id: string) => api<CorpusDetail>(`/api/corpora/${id}`),
  create: (d: CorpusDetails) => api<{ id: string }>("/api/corpora", { method: "POST", json: d }),
  update: (id: string, d: Partial<CorpusDetails> & { style?: CorpusStyle; shared?: boolean; detectStyle?: boolean }) => api<CorpusDetail>(`/api/corpora/${id}`, { method: "PATCH", json: d }),
  remove: (id: string) => api(`/api/corpora/${id}`, { method: "DELETE" }),
  review: (id: string) => api<{ viewer: string; texts: Record<string, string> }>(`/api/corpora/${id}?review=1`),
  section: (id: string, sectionId: string) => api<{ text: string; figures: import("./corpus").BookFigure[] | null }>(`/api/corpora/${id}/sections/${sectionId}`),
  pictures: (id: string, fileId: string) => api(`/api/corpora/${id}/files/${fileId}?pictures=1`, { method: "POST" }),
  retryFile: (id: string, fileId: string) => api(`/api/corpora/${id}/files/${fileId}`, { method: "POST" }),
  removeFile: (id: string, fileId: string) => api(`/api/corpora/${id}/files/${fileId}`, { method: "DELETE" }),
  addFile: (id: string, file: File) => {
    if (file.size > CORPUS_FILE_BYTES) return Promise.reject(new Error("is over 30 MB. Upload one chapter at a time."));
    const body = new FormData();
    body.append("file", file);
    return api(`/api/corpora/${id}/files`, { method: "POST", body });
  },
};

/** Upload one after another, so they're read in the order they were picked. Returns a line for each file that didn't make it. */
export async function uploadAll(id: string, files: File[], onProgress: (done: number) => void) {
  const problems: string[] = [];
  for (const [i, f] of files.entries()) {
    onProgress(i);
    try { await corpusApi.addFile(id, f); }
    catch (e) { problems.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return problems;
}

/** Materials this teacher can use. Refreshes when they come back to the tab, e.g. after adding one in another tab. */
export function useCorpora() {
  const [corpora, setCorpora] = useState<CorpusSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => { corpusApi.list().then((c) => { setCorpora(c); setError(null); }, (e: Error) => setError(e.message)); }, []);
  useEffect(() => {
    reload();
    const back = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [reload]);
  return { corpora, error, reload };
}
