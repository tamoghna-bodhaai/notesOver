"use client";
/**
 * "Download worksheet": pick questions, branding, version (worksheet / answer key / with solutions), PDF or Word,
 * see the PDF it will make, and download it. Files come from the worker and are reused for identical requests.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Download, Loader2, X } from "lucide-react";
import { Button, MathText, useDialog } from "@/components/ui";
import { FORMATS, VARIANTS, type FormatId, type VariantId } from "@/lib/brand";
import { api, useBrands, waitForExport, type ExportStatus } from "@/lib/brandClient";
import { useStore } from "@/lib/store";
import { defaultWorksheetName, type WorksheetKind } from "@/lib/worksheetExport";

type Group = { id: string; heading: string; kind: "exercise" | "problems" | "examples"; published: boolean; questions: { id: string; text: string; hasAnswer: boolean; hasSteps: boolean }[] };
type Source = { title: string; brandId: string | null; groups: Group[] };
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function WorksheetDialog({ lessonId, kind = "practice", onClose }: { lessonId: string; kind?: WorksheetKind; onClose: () => void }) {
  const worked = kind === "examples";
  const title = worked ? "Download worked solutions" : kind === "problems" ? "Download additional problems" : "Download worksheet";
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, onClose);
  const defaultBrand = useStore((s) => s.settings.brandId); // undefined: never chosen; null: "No branding"
  const { brands, error: brandError, reload } = useBrands();
  const [source, setSource] = useState<Source | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [brandId, setBrandId] = useState<string>("");
  const [variant, setVariant] = useState<VariantId>(kind === "practice" ? "worksheet" : "solutions");
  const [format, setFormat] = useState<FormatId>("pdf");
  const [name, setName] = useState<string | null>(null);
  const [studentLine, setStudentLine] = useState(!worked);
  const [answerSpace, setAnswerSpace] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<{ url?: string; busy: boolean; error?: string }>({ busy: false });
  const [download, setDownload] = useState<{ busy: boolean; error?: string; done?: string }>({ busy: false });

  useEffect(() => {
    api<Source>(`/api/lessons/${lessonId}/worksheet?kind=${kind}`).then((s) => {
      setSource(s);
      // Published exercises and every worksheet problem start ticked; drafts are there to add.
      setPicked(new Set(s.groups.filter((g) => g.published).flatMap((g) => g.questions.map((q) => q.id))));
    }, (e: Error) => setLoadError(e.message));
  }, [kind, lessonId]);

  // Branding: the one this lesson last used, else the teacher's default, else (no default chosen yet) their most
  // recently edited one. Skip any that were deleted.
  useEffect(() => {
    if (!source || !brands) return;
    const want = [source.brandId, defaultBrand].find((id) => id && brands.some((b) => b.id === id));
    setBrandId(want ?? (defaultBrand === undefined ? brands[0]?.id ?? "" : ""));
  }, [source, brands, defaultBrand]);

  const ordered = useMemo(() => source?.groups.flatMap((g) => g.questions).filter((q) => picked.has(q.id)) ?? [], [source, picked]);
  const standardName = source ? defaultWorksheetName(source.title, kind, variant) : "";
  const needsSteps = variant === "solutions";
  const unsolved = ordered.filter((q) => !q.hasAnswer || (needsSteps && !q.hasSteps)).length;
  const request = useMemo(() => ({
    kind, brandId: brandId || null, variant, itemIds: ordered.map((q) => q.id), options: { studentLine, answerSpace: variant === "worksheet" && answerSpace },
  }), [kind, brandId, variant, ordered, studentLine, answerSpace]);

  // Preview: the PDF twin of what will download, made a moment after the last change.
  useEffect(() => {
    if (!source || !brands || !request.itemIds.length) { setPreview({ busy: false }); return; }
    const ac = new AbortController();
    setPreview((p) => ({ url: p.url, busy: true }));
    const deadline = setTimeout(() => {
      ac.abort();
      setPreview({ busy: false, error: "Preview took too long. Your selections are saved in this dialog." });
    }, 20000);
    const t = setTimeout(() => {
      api<ExportStatus>(`/api/lessons/${lessonId}/exports`, { method: "POST", json: { ...request, format: "pdf" }, signal: ac.signal })
        .then((s) => waitForExport(s, ac.signal))
        .then((url) => { if (!ac.signal.aborted) setPreview({ url, busy: false }); },
          (e: Error) => { if (!ac.signal.aborted) setPreview({ busy: false, error: e.message }); })
        .finally(() => clearTimeout(deadline));
    }, 500);
    return () => { clearTimeout(t); clearTimeout(deadline); ac.abort(); };
  }, [lessonId, request, source, brands, attempt]);

  async function save() {
    setDownload({ busy: true });
    try {
      const s = await api<ExportStatus>(`/api/lessons/${lessonId}/exports`, { method: "POST", json: { ...request, format, name } });
      const url = await waitForExport(s);
      const a = document.createElement("a");
      a.href = url;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setDownload({ busy: false, done: `${worked ? "Worked solutions" : VARIANTS.find((v) => v.id === variant)!.label} downloaded as ${format === "pdf" ? "PDF" : "Word"}.` });
    } catch (e) { setDownload({ busy: false, error: (e as Error).message }); }
  }

  const toggle = (ids: string[], on: boolean) => setPicked((prev) => {
    const next = new Set(prev);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    return next;
  });

  return (
    <div ref={ref} className="fixed inset-0 z-40 flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="ws-title">
      <button className="absolute inset-0 bg-black/60" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div className="relative flex w-full md:max-w-6xl h-[94dvh] md:h-[90dvh] flex-col bg-surface border border-subtle rounded-t-[20px] md:rounded-[20px] fade-up overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 md:px-6 pt-5 pb-3 border-b border-subtle">
          <div>
            <h2 id="ws-title" className="t-h2">{title}</h2>
            <p className="t-small text-fg2 mt-0.5">{worked ? "Print or share the questions, answers, and steps with students." : "Print it for class or homework, with your school’s branding."}</p>
          </div>
          <button onClick={onClose} className="size-11 -m-2 grid place-items-center text-fg2 hover:text-fg" aria-label="Close"><X size={20} aria-hidden /></button>
        </div>

        {loadError ? <p role="alert" className="p-6 text-red">{loadError}</p> : !source ? (
          <div className="p-6 t-small text-fg2 inline-flex items-center gap-2" role="status"><Loader2 size={16} className="animate-spin" aria-hidden />Loading questions…</div>
        ) : !source.groups.length ? (
          <div className="p-6 grid gap-2 max-w-lg">
            <p className="font-medium">{worked ? "No worked examples yet" : "Nothing to put on a worksheet yet"}</p>
            <p className="t-small text-fg2">{worked ? "Generate worked examples from the lesson to include them here." : "Generate exercises for the lesson or upload a worksheet of problems."}</p>
          </div>
        ) : (
          <div className="grid flex-1 min-h-0 grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <div className="min-h-0 overflow-y-auto px-5 md:px-6 py-5 grid grid-cols-[minmax(0,1fr)] content-start gap-6">
              <fieldset className="min-w-0 grid grid-cols-[minmax(0,1fr)] gap-3">
                <legend className="font-medium mb-1">What to include <span className="t-small text-fg2 font-normal">· {ordered.length} question{ordered.length === 1 ? "" : "s"}</span></legend>
                {source.groups.map((g) => {
                  const ids = g.questions.map((q) => q.id);
                  const n = ids.filter((id) => picked.has(id)).length;
                  return (
                    <div key={g.id} className="relative rounded-[8px] border border-subtle">
                      <label className="absolute top-1 left-0 grid size-11 place-items-center cursor-pointer">
                        <input type="checkbox" className="size-6 accent-[var(--accent-blue)]" aria-label={`Include all of ${g.heading}`}
                          checked={n === ids.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < ids.length; }}
                          onChange={(e) => toggle(ids, e.target.checked)} />
                      </label>
                      <details open={source.groups.length <= 2}>
                        <summary className="ml-12 cursor-pointer pr-3 py-2.5 min-h-12">
                          <span className="inline-block align-top max-w-[85%]">
                            <span className="block truncate font-medium t-small">{g.heading}</span>
                            <span className="block t-caption font-normal text-fg2">
                              {n} of {ids.length} ticked{g.kind === "exercise" && !g.published ? " · draft, not shown to students yet" : ""}
                            </span>
                          </span>
                        </summary>
                        <ul className="border-t border-subtle divide-y divide-[var(--border-subtle)]">
                          {g.questions.map((q) => (
                            <li key={q.id}>
                              <label className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-raised">
                                <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[var(--accent-blue)]" checked={picked.has(q.id)} onChange={(e) => toggle([q.id], e.target.checked)} />
                                <span className="min-w-0 flex-1 t-small"><MathText text={q.text} previewLines={2} /></span>
                                {((needsSteps && !q.hasSteps) || !q.hasAnswer) && (
                                  <span className="t-caption text-fg3 shrink-0 mt-0.5">{needsSteps && !q.hasSteps ? "Missing steps" : "Missing answer"}</span>
                                )}
                              </label>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </div>
                  );
                })}
              </fieldset>

              <div className="grid gap-2">
                <label htmlFor="ws-brand" className="font-medium">Branding</label>
                <div className="flex flex-wrap items-center gap-3">
                  <select id="ws-brand" value={brandId} onChange={(e) => setBrandId(e.target.value)} disabled={!brands}
                    className="h-11 md:h-10 min-w-56 rounded-[7px] border border-subtle bg-surface px-2">
                    <option value="">No branding</option>
                    {brands?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <Link href={brands?.length ? "/branding" : "/branding/new"} className="t-small font-medium text-blue hover:underline underline-offset-4">
                    {brands?.length ? "Manage branding" : "Add your school's branding"}
                  </Link>
                </div>
              </div>

              {!worked && <Choice label="Version" value={variant} onChange={setVariant} options={VARIANTS.map((v) => ({ id: v.id, label: v.label, hint: v.hint }))} />}
              {variant !== "worksheet" && unsolved > 0 && (
                <p className="flex items-start gap-2 rounded-[8px] bg-yellow/10 p-3 t-small" role="status">
                  <AlertTriangle size={16} className="text-yellow mt-0.5 shrink-0" aria-hidden />
                  <span>{unsolved} question{unsolved === 1 ? " has" : "s have"} {needsSteps ? "an incomplete worked solution" : "no answer yet"}.</span>
                </p>
              )}
              <Choice label="File type" value={format} onChange={setFormat} options={FORMATS.map((f) => ({ id: f.id, label: f.label, hint: f.id === "pdf" ? "Ready to print" : "Edit before printing" }))} />
              <div className="grid gap-2">
                <label htmlFor="ws-name" className="font-medium">Name</label>
                <div className="flex items-center gap-2">
                  <input id="ws-name" value={name ?? standardName} placeholder={standardName} maxLength={120}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => { if (!name?.trim() || name.trim() === standardName) setName(null); }}
                    aria-describedby="ws-extension"
                    className="h-11 md:h-10 w-full min-w-0 rounded-[7px] border border-subtle bg-surface px-2" />
                  <span id="ws-extension" className="t-small text-fg2">.{format}</span>
                </div>
              </div>

              {!worked && <fieldset className="min-w-0 grid gap-2">
                <legend className="font-medium mb-1">On the page</legend>
                <label className="flex items-center gap-3 t-small min-h-9">
                  <input type="checkbox" className="size-4 accent-[var(--accent-blue)]" checked={studentLine} onChange={(e) => setStudentLine(e.target.checked)} />
                  Name, class, roll no. and date line
                </label>
                <label className={cx("flex items-center gap-3 t-small min-h-9", variant !== "worksheet" && "text-fg3")}>
                  <input type="checkbox" className="size-4 accent-[var(--accent-blue)]" checked={variant === "worksheet" && answerSpace} disabled={variant !== "worksheet"} onChange={(e) => setAnswerSpace(e.target.checked)} />
                  Ruled lines to write answers{variant !== "worksheet" ? " (worksheet only)" : ""}
                </label>
              </fieldset>}
            </div>

            <div className="hidden md:flex min-h-0 flex-col border-l border-subtle bg-raised p-4 gap-2">
              <div className="flex items-center justify-between t-small text-fg2">
                <span>Preview{format === "docx" ? " (the Word file matches this PDF)" : ""}</span>
                {preview.busy && <span className="inline-flex items-center gap-1.5" role="status"><Loader2 size={14} className="animate-spin" aria-hidden />Updating…</span>}
              </div>
              {!ordered.length ? (
                <div className="grid flex-1 place-items-center t-small text-fg2">Tick at least one question to see the worksheet.</div>
              ) : preview.error ? (
                <p className="t-small text-fg2">Preview unavailable</p>
              ) : preview.url ? (
                <iframe key={preview.url} title="Worksheet preview" src={`${preview.url}?inline=1#view=FitH&toolbar=0`}
                  className={cx("flex-1 w-full rounded-[4px] border border-subtle bg-white transition-opacity", preview.busy && "opacity-60")} />
              ) : (
                <div className="grid flex-1 place-items-center t-small text-fg2"><span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" aria-hidden />Typesetting…</span></div>
              )}
            </div>
          </div>
        )}

        {source && source.groups.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-subtle px-5 md:px-6 py-3 pb-safe">
            {(preview.error || brandError) && <div className="flex w-full items-center gap-3 t-small">
              <p role="alert" className="flex-1 text-red">{brandError ?? preview.error}</p>
              <Button variant="secondary" onClick={() => brandError ? reload() : setAttempt((n) => n + 1)}>Retry preview</Button>
            </div>}
            <span aria-live="polite" className={cx("t-small mr-auto", download.error ? "text-red" : "text-fg2")}>{download.error ?? download.done ?? ""}</span>
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button onClick={() => void save()} disabled={download.busy || !ordered.length}>
              {download.busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Download size={16} aria-hidden />}
              {download.busy ? "Preparing…" : `Download ${format === "pdf" ? "PDF" : "Word"}`}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: string; hint: string }[] }) {
  return (
    <fieldset className="min-w-0 grid gap-2">
      <legend className="font-medium mb-1">{label}</legend>
      <div className={cx("grid gap-2", options.length > 2 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2")}>
        {options.map((o) => (
          <label key={o.id} className={cx("relative grid gap-0.5 rounded-[8px] border px-3 py-2.5 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue",
            value === o.id ? "border-blue bg-blue/5" : "border-subtle hover:border-blue/40")}>
            <input type="radio" name={label} className="sr-only" checked={value === o.id} onChange={() => onChange(o.id)} />
            <span className="t-small font-medium">{o.label}</span>
            <span className="t-caption font-normal text-fg2">{o.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
