"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, X } from "lucide-react";
import { CorpusDropzone, CorpusFields } from "@/components/CorpusFields";
import { Breadcrumbs, Button, Card, usePageTitle } from "@/components/ui";
import { corpusApi, uploadAll, type CorpusDetails } from "@/lib/corpusClient";

export default function NewTextbookPage() {
  usePageTitle("Add material");
  const router = useRouter();
  const [details, setDetails] = useState<CorpusDetails>({ name: "", board: null, grade: null, subject: null });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // Opened from Create lesson: start with that lesson's board, class and subject.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setDetails((d) => ({ ...d, board: q.get("board"), grade: Number(q.get("grade")) || null, subject: q.get("subject") }));
  }, []);

  const add = (more: File[]) => {
    setFiles((cur) => [...cur, ...more]);
    if (!details.name.trim() && more[0]) setDetails((d) => ({ ...d, name: more[0].name.replace(/\.[^.]+$/, "").slice(0, 120) }));
  };
  const save = async () => {
    setError(""); setBusy("Creating…");
    try {
      const { id } = await corpusApi.create(details);
      const problems = await uploadAll(id, files, (i) => setBusy(`Uploading ${i + 1} of ${files.length}…`));
      if (problems.length) sessionStorage.setItem(`corpus-upload:${id}`, problems.join("\n"));
      router.push(`/textbooks/${id}`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(""); }
  };
  const missing = !details.name.trim() ? "Give it a name" : !files.length ? "Add at least one file" : "";

  return (
    <div className="max-w-3xl mx-auto pb-16 grid gap-6">
      <div>
        <Breadcrumbs items={[{ label: "Textbooks & notes", href: "/textbooks" }, { label: "Add material" }]} />
        <h1 className="t-h1 mt-2">Add material</h1>
        <p className="mt-1 text-fg2">We&apos;ll read every page and work out how it explains things. You can adjust that before using it.</p>
      </div>
      <Card className="p-5 grid gap-5">
        <CorpusFields value={details} onChange={setDetails} disabled={!!busy} />
        <CorpusDropzone onFiles={add} disabled={!!busy} />
        {files.length > 0 && (
          <ul className="grid gap-1.5" aria-label="Files to add">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2.5 rounded-[8px] bg-raised pl-3 pr-1 t-small">
                <FileText size={16} className="shrink-0 text-fg2" aria-hidden /><span className="min-w-0 flex-1 truncate">{f.name}</span>
                <button type="button" disabled={!!busy} aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, n) => n !== i))} className="size-11 md:size-9 grid place-items-center text-fg2 hover:text-fg"><X size={16} aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
        {error && <p role="alert" className="t-small text-red">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {missing && <span className="t-small text-fg2">{missing}</span>}
          <Button onClick={() => void save()} disabled={!!busy || !!missing}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy || "Add and read"}</Button>
        </div>
      </Card>
    </div>
  );
}
