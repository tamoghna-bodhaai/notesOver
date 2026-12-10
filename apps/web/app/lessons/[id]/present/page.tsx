"use client";
import { use, useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Stage } from "@/components/LessonStage";
import { lessonSteps, type LessonOutlineItem } from "@/lib/lessonOrder";
import { LessonVideo } from "@/components/LessonVideo";
import { ExerciseWorksheet } from "@/components/ExerciseWorksheet";
import { ButtonLink, EmptyState, usePageTitle } from "@/components/ui";

type Lesson = { title: string; items: LessonOutlineItem[] };

/** Classroom mode: move through the lesson's videos and published exercises. */
export default function Present({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [failed, setFailed] = useState("");
  const [stepId, setStepId] = useState<string>();
  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`/api/lessons/${id}`, { cache: "no-store", signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "This lesson didn't load.");
    if (!signal?.aborted) {
      setLesson(data);
      setFailed("");
    }
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch((error: unknown) => {
      if (!controller.signal.aborted) setFailed(error instanceof Error ? error.message : "This lesson didn't load.");
    });
    return () => controller.abort();
  }, [load]);
  // Solutions finishing during class appear without anyone pressing anything; a failed check is retried next time.
  const poll = useCallback(() => { void load().catch(() => {}); }, [load]);
  usePageTitle(lesson ? `Presenting ${lesson.title}` : "Present");
  const steps = lessonSteps(lesson?.items ?? []);
  const i = Math.max(0, steps.findIndex((step) => step.id === stepId));
  const step = steps[i];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !step || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLVideoElement) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") setStepId(steps[Math.min(i + 1, steps.length - 1)].id);
      if (e.key === "ArrowLeft" || e.key === "PageUp") setStepId(steps[Math.max(i - 1, 0)].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, step, steps]);

  const back = <ButtonLink href={`/lessons/${id}`} variant="secondary">Back to the lesson</ButtonLink>;
  if (failed && !lesson) return <div className="p-6"><h1 className="sr-only">Present</h1><EmptyState title="This lesson can't be presented right now." body={failed} cta={back} /></div>;
  if (!lesson) return <div role="status" className="grid place-items-center min-h-dvh text-fg2"><Loader2 className="animate-spin" aria-hidden /><span className="sr-only">Loading lesson…</span></div>;
  if (!step) return <div className="p-6"><h1 className="sr-only">Present</h1><EmptyState title="Nothing is ready to present yet." body="Generate a video or publish an exercise first." cta={back} /></div>;
  return (
    <div className="px-4 md:px-8 py-4 md:py-6">
      {failed && <p role="alert" className="mb-2 text-red t-small">{failed}</p>}
      <Stage title={lesson.title} steps={steps} i={i} setI={(index) => setStepId(steps[index].id)} exit={`/lessons/${id}`} presenting>
        {step.kind === "exercise" ? (
          <ExerciseWorksheet key={step.id} title={step.title} questions={step.questions}
            renderSolution={(question, label) => <LessonVideo lessonId={id} itemId={question.id} title={label} />}
            poll={poll} />
        ) : <LessonVideo key={step.id} ink lessonId={id} itemId={step.id} title={step.item.title || `Video ${i + 1}`} />}
      </Stage>
    </div>
  );
}
