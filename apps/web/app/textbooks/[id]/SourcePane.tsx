import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { CorpusFile } from "@/lib/corpus";

function PdfPage({ pdf, page, zoom }: { pdf: PDFDocumentProxy; page: number; zoom: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false, task: RenderTask | undefined;
    const el = canvas.current!;
    async function draw() {
      const sheet = await pdf.getPage(page);
      if (disposed) return;
      const viewport = sheet.getViewport({ scale: 2200 / Math.max(sheet.getViewport({ scale: 1 }).width, sheet.getViewport({ scale: 1 }).height) });
      el.width = viewport.width;
      el.height = viewport.height;
      task = sheet.render({ canvas: el, viewport });
      await task.promise;
    }
    draw().catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; task?.cancel(); };
  }, [pdf, page]);
  return error ? <p role="alert">This page could not be displayed.</p> :
    <canvas ref={canvas} style={{ width: zoom + "%" }} role="img" aria-label={"Original PDF page " + page} />;
}

export function SourcePane({ id, file, start }: { id: string; file: CorpusFile; start: number }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [image, setImage] = useState("");
  const [text, setText] = useState<string>();
  const [error, setError] = useState(false);
  const [page, setPage] = useState(start || 1);
  const [zoom, setZoom] = useState(100);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => { setPage(start || 1); }, [start]);
  useEffect(() => { view.current?.scrollTo(0, 0); }, [page]);
  useEffect(() => {
    const controller = new AbortController();
    let url = "", task: import("pdfjs-dist").PDFDocumentLoadingTask | undefined;
    async function open() {
      const result = await fetch("/api/corpora/" + id + "/files/" + file.id, { signal: controller.signal });
      if (!result.ok) throw new Error();
      if (file.kind === "text") return setText(await result.text());
      const data = await result.arrayBuffer();
      if (file.kind === "image") {
        if (!controller.signal.aborted) setImage(url = URL.createObjectURL(new Blob([data])));
        return;
      }
      // Load the prebuilt ES module directly so webpack does not rewrite its internal exports.
      const moduleUrl = new URL("pdfjs-dist/build/pdf.min.mjs", import.meta.url);
      const reader: typeof import("pdfjs-dist") = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl.href);
      if (controller.signal.aborted) return;
      reader.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      task = reader.getDocument({ data, isEvalSupported: false });
      setPdf(await task.promise);
    }
    open().catch(e => { if (!controller.signal.aborted) { console.warn("Source preview failed", e.message); setError(true); } });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); void task?.destroy(); };
  }, [id, file.id, file.kind]);
  const control = "grid size-9 place-items-center rounded-full hover:bg-raised disabled:opacity-40";
  return <section aria-label="Source" className="flex min-h-0 min-w-0 flex-col border-subtle bg-canvas @min-[820px]:border-l">
    <div className="border-b border-subtle bg-surface px-3 py-2">
      <h3 className="truncate t-small font-medium">{file.kind === "text" ? "Source text" : "Original"} · {file.name}</h3>
      <div className="flex flex-wrap items-center justify-between t-small">
        {pdf && <div className="flex items-center">
          <button className={control} aria-label="Previous source page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/></button>
          <span aria-live="polite">{page} / {pdf.numPages}</span>
          <button className={control} aria-label="Next source page" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}><ChevronRight size={16}/></button>
        </div>}
        <div className="flex items-center">
          <button className={control} aria-label="Zoom out" disabled={zoom <= 75} onClick={() => setZoom(zoom - 25)}><ZoomOut size={16}/></button>
          <button onClick={() => setZoom(100)} aria-label="Reset zoom">{zoom}%</button>
          <button className={control} aria-label="Zoom in" disabled={zoom >= 300} onClick={() => setZoom(zoom + 25)}><ZoomIn size={16}/></button>
        </div>
      </div>
    </div>
    <div ref={view} tabIndex={0} className="min-h-0 flex-1 overflow-auto p-3">
      {error ? <p role="alert">Could not open the source. Close and reopen to retry.</p> :
        pdf ? <PdfPage key={page} pdf={pdf} page={page} zoom={zoom}/> :
        image ? <img src={image} alt={file.name} onError={() => setError(true)} className="max-w-none" style={{ width: zoom + "%" }}/> :
        text !== undefined ? <p className="whitespace-pre-wrap wrap-anywhere" style={{ fontSize: zoom + "%" }}>{text}</p> :
        <p role="status">Opening source…</p>}
    </div>
  </section>;
}
