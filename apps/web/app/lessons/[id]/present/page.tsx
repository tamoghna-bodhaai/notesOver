"use client";
import { use, useCallback, useEffect, useState } from "react";
import { StudentQuestionControls } from "@/app/l/[token]/StudentQuestionControls";
import { checkStudentAnswer, describeStudentQuestion } from "@/lib/studentAnswers";
import type { StudentResponse } from "@/lib/studentPractice";
import type { ExerciseType } from "@/lib/exerciseSettings";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Stage } from "@/components/LessonStage";
import { lessonSteps, type LessonOutlineItem } from "@/lib/lessonOrder";
import { LessonVideo } from "@/components/LessonVideo";
import { ExerciseWorksheet } from "@/components/ExerciseWorksheet";
import { ButtonLink, EmptyState, usePageTitle } from "@/components/ui";

type Item = LessonOutlineItem & { answer: string | null; solution: string | null; exerciseType?: ExerciseType | null };
type Lesson = { title: string; items: Item[] };

/** Classroom mode: move through the lesson's videos and published exercises. */
export default function Present({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const preview = useSearchParams().get("preview") === "student";
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [responses, setResponses] = useState<Record<string, StudentResponse>>({});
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
  usePageTitle(preview ? "Student preview" : lesson ? `Presenting ${lesson.title}` : "Present");
  // The teacher already owns these answers. Keep practice local and never open a student session.
  const items = lesson?.items ?? [];
  const steps = lessonSteps(preview ? items.map((item) => item.exerciseFor
    ? { ...item, ...describeStudentQuestion(item, item.id) }
    : item) : items);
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
      {preview && <p className="mb-4 text-fg2">Student preview · Published content only. No student progress is recorded.</p>}
      <Stage title={lesson.title} steps={steps} i={i} setI={(index) => setStepId(steps[index].id)} exit={`/lessons/${id}`} presenting={!preview}>
        {step.kind === "exercise" ? (
          <ExerciseWorksheet key={step.id} title={step.title} questions={step.questions}
            renderSolution={(question, label) => <LessonVideo lessonId={id} itemId={question.id} title={label} />}
            renderPractice={preview ? (question, number) => {
              const item = items.find((entry) => entry.id === question.id);
              if (!item || !question.practice) return null;
              return <StudentQuestionControls question={question} number={number} practice={question.practice}
                preview={{ check: (answer) => checkStudentAnswer(item, answer), solution: item.solution?.trim() || item.answer }}
                response={responses[item.id]} onBlur={() => {}} onChanged={poll}
                onAnswer={(answer, feedback) => setResponses((prev) => ({ ...prev, [item.id]: { revision: item.id, answer, feedback } }))}
                renderVideo={() => <LessonVideo lessonId={id} itemId={item.id} title={`Solution to question ${number}`} />} />;
            } : undefined}
            poll={poll} />
        ) : <LessonVideo key={step.id} ink lessonId={id} itemId={step.id} title={step.item.title || `Video ${i + 1}`} />}
      </Stage>
    </div>
  );
}
