"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Button, MathText } from "@/components/ui";
import { updateProblem } from "@/lib/store";
import { getSourceFile, peekSourceFile } from "@/lib/source-files";
import type { Problem } from "@/lib/types";

function SourcePreview({ materialId }: { materialId: string }) {
  // In memory for this tab; otherwise read back from IndexedDB (survives reloads).
  const [file, setFile] = useState<File | undefined>(() => peekSourceFile(materialId));
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    void getSourceFile(materialId).then((f) => { if (live) setFile(f); });
    return () => { live = false; };
  }, [materialId]);
  useEffect(() => {
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setUrl(blobUrl);
    return () => URL.revokeObjectURL(blobUrl);
  }, [file]);
  if (!file || !url || file.name === "pasted.txt") return null; // pasted text is already shown as the question
  if (/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
    return <details><summary className="cursor-pointer t-small text-blue">Original image</summary><img src={url} alt={file.name} className="mt-2 max-h-96 object-contain" /></details>;
  }
  if (file.type === "application/pdf") {
    return <details><summary className="cursor-pointer t-small text-blue">Original PDF</summary><object data={url} type="application/pdf" className="w-full h-80"><a href={url} download={file.name}>Download original PDF</a></object></details>;
  }
  return <a href={url} download={file.name} className="text-blue t-small">Download original {file.name}</a>;
}

export function ProblemReview({ problem, children }: { problem: Problem; children?: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");
  const [solution, setSolution] = useState("");
  return <>
    <SourcePreview materialId={problem.materialId} />
    {editing ? <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      if (!text.trim()) return;
      updateProblem(problem.id, text.trim(), answer.trim() || undefined, solution.trim() || undefined);
      setEditing(false);
    }}>
      <label className="t-small">Question<textarea className="block w-full bg-raised rounded p-2" rows={5} required value={text} onChange={e => setText(e.target.value)} /></label>
      <label className="t-small">Given answer (optional)<textarea className="block w-full bg-raised rounded p-2" rows={2} value={answer} onChange={e => setAnswer(e.target.value)} /></label>
      <label className="t-small">Worked solution (optional, the lesson follows these steps if they check out)<textarea className="block w-full bg-raised rounded p-2" rows={5} value={solution} onChange={e => setSolution(e.target.value)} /></label>
      <div className="flex gap-2"><Button disabled={!text.trim()}>Save correction</Button><Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button></div>
    </form> : <>
      <MathText text={problem.text} className="t-small leading-6 whitespace-pre-line break-words" />
      {problem.answer && <div className="t-small text-fg2">Given answer <MathText text={problem.answer} className="whitespace-pre-line" /></div>}
      {problem.solution && <details className="t-small text-fg2"><summary>Worked solution provided</summary><MathText text={problem.solution} className="leading-6 whitespace-pre-line break-words" /></details>}
      <div className="flex flex-wrap gap-2 items-center">{children}<Button variant="ghost" onClick={() => {
        setText(problem.text); setAnswer(problem.answer ?? ""); setSolution(problem.solution ?? ""); setEditing(true);
      }}>Edit question, answer or solution</Button></div>
    </>}
  </>;
}
