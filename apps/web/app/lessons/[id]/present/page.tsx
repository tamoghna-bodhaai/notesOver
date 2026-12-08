"use client";
import { use, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Stage, byKind } from "@/components/LessonStage";
import { ButtonLink, EmptyState, usePageTitle } from "@/components/ui";

type Item = { id: string; kind: string; text: string; title?: string; status: string };
type Lesson = { title: string; items: Item[] };

/** Classroom mode: the lesson's finished videos in order, one at a time, with the problem beside it. ← / → step. */
export default function Present({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [failed, setFailed] = useState("");
  const [i, setI] = useState(0);
  useEffect(() => {
    fetch(`/api/lessons/${id}`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "This lesson didn't load."); setLesson(d); })
      .catch((e: unknown) => setFailed(e instanceof Error ? e.message : "This lesson didn't load."));
  }, [id]);
  usePageTitle(lesson ? `Presenting ${lesson.title}` : "Present");
  const items = byKind(lesson?.items.filter((x) => x.status === "done") ?? []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") setI((n) => Math.min(n + 1, items.length - 1));
      if (e.key === "ArrowLeft" || e.key === "PageUp") setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items.length]);

  const back = <ButtonLink href={`/lessons/${id}`} variant="secondary">Back to the lesson</ButtonLink>;
  if (failed) return <div className="p-6"><h1 className="sr-only">Present</h1><EmptyState title="This lesson can't be presented right now." body={failed} cta={back} /></div>;
  if (!lesson) return <div role="status" className="grid place-items-center min-h-dvh text-fg2"><Loader2 className="animate-spin" aria-hidden /><span className="sr-only">Loading lesson…</span></div>;
  if (!items.length) return <div className="p-6"><h1 className="sr-only">Present</h1><EmptyState title="No finished videos yet." body="Generate at least one video in this lesson, then present it." cta={back} /></div>;
  const it = items[Math.min(i, items.length - 1)];
  return (
    <div className="px-4 md:px-8 py-4 md:py-6">
      <Stage title={lesson.title} items={items} it={it} i={i} setI={setI} src={`/api/lessons/${id}/items/${it.id}/file`} exit={`/lessons/${id}`} presenting />
    </div>
  );
}
