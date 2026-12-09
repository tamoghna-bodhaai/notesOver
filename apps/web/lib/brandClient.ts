"use client";
/** Browser side of school branding and worksheet files: fetch helpers and the brand list hook. */
import { useCallback, useEffect, useState } from "react";
import type { Brand, BrandCatalogue, BrandSummary } from "./brand";

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    cache: "no-store",
    ...rest,
    ...(json !== undefined ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json" } } : {}),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.error ?? (res.status >= 500 ? "Something went wrong on our side. Try again." : "That didn't work. Try again."), res.status);
  return body as T;
}

export type ExportStatus = { id: string; status: "queued" | "rendering" | "done" | "failed"; error?: string | null; unsolved?: number };

/** Wait until a worksheet file is made. Resolves with its file URL; rejects with the reason it failed. */
export async function waitForExport(start: ExportStatus, signal?: AbortSignal): Promise<string> {
  let s = start;
  for (let i = 0; s.status !== "done"; i++) {
    if (s.status === "failed") throw new Error(s.error || "The worksheet couldn't be made. Try again.");
    if (i > 120) throw new Error("This is taking longer than usual. Try again in a minute.");
    await new Promise((r, reject) => {
      const t = setTimeout(r, i < 10 ? 700 : 1500);
      signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("aborted", "AbortError")); }, { once: true });
    });
    s = await api<ExportStatus>(`/api/exports/${s.id}`, { signal });
  }
  return `/api/exports/${s.id}/file`;
}

export const brandsApi = {
  list: () => api<BrandSummary[]>("/api/brands"),
  get: (id: string) => api<Brand>(`/api/brands/${id}`),
  catalogue: () => api<BrandCatalogue>("/api/brand-templates"),
  save: (b: Brand) => (b.id ? api<Brand>(`/api/brands/${b.id}`, { method: "PUT", json: b }) : api<Brand>("/api/brands", { method: "POST", json: b })),
  remove: (id: string) => api<{ ok: true }>(`/api/brands/${id}`, { method: "DELETE" }),
  preview: (b: Brand, signal?: AbortSignal) =>
    api<ExportStatus>("/api/brands/preview", { method: "POST", json: b, signal }).then((s) => waitForExport(s, signal)),
};

/** The teacher's saved brandings (without logo bytes). `null` while loading. */
export function useBrands() {
  const [brands, setBrands] = useState<BrandSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    setError(null);
    brandsApi.list().then(setBrands, (e: Error) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);
  return { brands, error, reload };
}
