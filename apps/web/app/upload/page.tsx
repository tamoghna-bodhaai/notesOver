"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { UploadCloud, Camera, FolderOpen, Type } from "lucide-react";
import { Button, Card, PageHeader } from "@/components/ui";
import { addTextMaterial, uploadMaterial } from "@/lib/store";

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.docx,.txt,.md,application/pdf,image/*,text/plain";

export default function UploadPage() {
  const router = useRouter();
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  function handle(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const f = files[0];
    if (f.size > 50 * 1024 * 1024) return setError("That file is over 50 MB. Try splitting it into smaller parts?");
    // Navigate immediately; the detail page shows extraction progress.
    router.push(`/materials/${uploadMaterial(f)}`);
  }

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader title="Upload" subtitle="Notes, worksheets, past papers. We'll pull out each problem." />

      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files); }}
        className={`flex flex-col items-center justify-center text-center gap-3 rounded-[14px] border-2 border-dashed px-6 py-14 md:py-20 cursor-pointer transition-colors duration-[200ms] ${drag ? "border-blue bg-blue/5" : "border-subtle hover:border-fg3"}`}
      >
        <UploadCloud size={40} strokeWidth={1.5} className={drag ? "text-blue" : "text-fg2"} />
        <span className="font-medium">
          <span className="hidden md:inline">Drop a file here, or </span>
          <span className="text-blue">browse</span>
        </span>
        <span className="t-small text-fg3">PDF, images, DOCX or text · up to 50 MB</span>
        <input ref={fileRef} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => handle(e.target.files)} />
      </label>
      {error && <p role="alert" className="mt-3 t-small text-red">{error}</p>}

      <div className="grid grid-cols-3 gap-3 mt-4">
        <Button variant="secondary" onClick={() => camRef.current?.click()} className="md:hidden"><Camera size={18} />Camera</Button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => handle(e.target.files)} />
        <Button variant="secondary" onClick={() => fileRef.current?.click()} className="md:hidden"><FolderOpen size={18} />Files</Button>
        <Button variant="secondary" onClick={() => setShowPaste((s) => !s)} className="md:col-span-3"><Type size={18} />Paste</Button>
      </div>

      {showPaste && (
        <Card className="mt-4 p-4 fade-up">
          <label htmlFor="paste" className="t-small text-fg2 block mb-2">Paste questions. Separate them with blank lines or numbers. Use $…$ for math.</label>
          <textarea
            id="paste"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            rows={8}
            placeholder={"1. Find $\\frac{d}{dx} x^3$.\n2. A spring with $k = 4$…"}
            className="w-full bg-raised rounded-[8px] border border-subtle p-3 font-mono text-[13px] leading-5 placeholder:text-fg3 focus:outline-none focus:border-blue"
          />
          <div className="flex justify-end mt-3">
            <Button disabled={paste.trim().length < 8} onClick={() => router.push(`/materials/${addTextMaterial("Pasted notes", paste)}`)}>Find problems</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
