"use client";
/** Name and scope of a textbook or set of notes, and its file picker. Shared by the new and edit pages. */
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { CORPUS_ACCEPT, CORPUS_FILE_PAGES } from "@/lib/corpus";
import type { CorpusDetails } from "@/lib/corpusClient";
import { BOARD_LABEL, SUBJECT_LABEL } from "@/lib/labels";

const input = "h-11 md:h-10 w-full rounded-[8px] border border-subtle bg-surface px-3 placeholder:text-fg3 disabled:opacity-60";

export function CorpusFields({ value, onChange, disabled }: { value: CorpusDetails; onChange: (v: CorpusDetails) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <label className="grid gap-1.5 t-small font-medium sm:col-span-3">Name
        <input className={input} value={value.name} maxLength={120} disabled={disabled} placeholder="e.g. NCERT Science, Class 10" onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </label>
      <label className="grid gap-1.5 t-small font-medium">Board
        <select className={input} value={value.board ?? ""} disabled={disabled} onChange={(e) => onChange({ ...value, board: e.target.value || null })}>
          <option value="">Any board</option>
          {(["cbse", "cisce", "wbbse", "wbchse"] as const).map((b) => <option key={b} value={b}>{BOARD_LABEL[b]}</option>)}
        </select>
      </label>
      <label className="grid gap-1.5 t-small font-medium">Class
        <select className={input} value={value.grade ?? ""} disabled={disabled} onChange={(e) => onChange({ ...value, grade: Number(e.target.value) || null })}>
          <option value="">Any class</option>
          {Array.from({ length: 12 }, (_, i) => {
            const grade = i + 1;
            return <option key={grade} value={grade}>Class {grade}</option>;
          })}
        </select>
      </label>
      <label className="grid gap-1.5 t-small font-medium">Subject
        <select className={input} value={value.subject ?? ""} disabled={disabled} onChange={(e) => onChange({ ...value, subject: e.target.value || null })}>
          <option value="">Any subject</option>
          {Object.entries(SUBJECT_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </div>
  );
}

export function CorpusDropzone({ onFiles, disabled }: { onFiles: (files: File[]) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) onFiles([...e.dataTransfer.files]); }}
      className={`grid justify-items-center gap-1 rounded-[20px] border border-dashed p-6 text-center transition-colors ${over ? "border-blue bg-blue/5" : "border-subtle"}`}>
      <button type="button" disabled={disabled} onClick={() => ref.current?.click()} className="inline-flex min-h-11 items-center gap-2 font-medium text-blue hover:underline disabled:opacity-50">
        <Upload size={18} strokeWidth={1.75} aria-hidden />Choose files or drop them here
      </button>
      <p className="t-small text-fg2">PDF, photo, Word or text. One chapter per file works best: up to {CORPUS_FILE_PAGES} pages and 30 MB each.</p>
      <p className="t-caption font-normal text-fg3">Only add material you&apos;re allowed to use for teaching.</p>
      <input ref={ref} type="file" multiple accept={CORPUS_ACCEPT} className="hidden" aria-label="Files to add"
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) onFiles(files); }} />
    </div>
  );
}
