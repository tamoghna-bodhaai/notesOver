"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Stage } from "@/components/LessonStage";
import { LessonVideo } from "@/components/LessonVideo";
import { ExerciseWorksheet } from "@/components/ExerciseWorksheet";
import { Button, Card } from "@/components/ui";
import type { LessonStep } from "@/lib/lessonOrder";
import { StudentQuestionControls } from "./StudentQuestionControls";
import { useLessonProgress } from "./useLessonProgress";
import { answeredCount } from "@/lib/studentPractice";

export function SharedPlayer({ token, title, steps, hasTutor, initialStep }: { token: string; title: string; steps: LessonStep[]; hasTutor: boolean; initialStep?: string }) {
  const router = useRouter();
  const poll = useCallback(() => router.refresh(), [router]);
  const stage = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const { progress, loadFailed, saveStatus, update, updateResponse, flush, retryLoad } = useLessonProgress(token, hasTutor);
  // A link to a specific step (from "My doubts") wins over the saved position, once.
  const jumped = useRef(false);
  useEffect(() => {
    if (!progress || jumped.current) return;
    jumped.current = true;
    if (initialStep && initialStep !== progress.stepId && steps.some((s) => s.id === initialStep)) update({ stepId: initialStep });
  }, [progress, initialStep, steps, update]);
  // Opening a video step counts it as watched for the dashboard's progress.
  const current = progress ? steps[Math.max(0, steps.findIndex((s) => s.id === progress.stepId))] : undefined;
  useEffect(() => {
    if (progress && current?.kind === "video" && !progress.watched?.[current.id]) update({ watched: { [current.id]: true } });
  }, [progress, current, update]);

  if (!progress) {
    return (
      <section className="mt-3 space-y-2">
        <h1 className="t-h1">{title}</h1>
        {loadFailed ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="t-small text-fg2">Couldn’t load your saved progress.</p>
            <Button variant="secondary" onClick={retryLoad}>Try again</Button>
          </div>
        ) : <p role="status" className="t-small text-fg2">Opening lesson…</p>}
      </section>
    );
  }

  const index = Math.max(0, steps.findIndex((step) => step.id === progress.stepId));
  const step = steps[index];
  const lastStep = index === steps.length - 1;
  const questions = steps.flatMap((entry) => entry.kind === "exercise" ? entry.questions : []);
  const answered = answeredCount(questions, progress);

  function goTo(index: number) {
    if (steps[index].id === step.id) return;
    update({ stepId: steps[index].id });
    stage.current?.focus();
  }

  function finish() {
    update({ stepId: step.id, finished: true });
    requestAnimationFrame(() => summary.current?.focus());
  }

  const renderVideo = (itemId: string, label: string) => hasTutor
    ? <LessonVideo key={itemId} token={token} itemId={itemId} title={label} />
    : <video key={itemId} src={`/api/share/${token}/items/${itemId}`} controls playsInline aria-label={label} className="w-full rounded-[10px] bg-black aspect-video" />;

  return (
    <div className="mt-3">
      <div ref={stage} tabIndex={-1}>
        <Stage title={title} steps={steps} i={index} setI={goTo}>
          {step.kind === "exercise" ? (
            <ExerciseWorksheet key={step.id} title={step.title} questions={step.questions}
              renderSolution={(question, label) => renderVideo(question.id, label)} poll={poll}
              renderPractice={(question, number) => {
                const practice = question.practice;
                if (!practice) return null;
                const saved = progress.responses?.[question.id];
                return <StudentQuestionControls key={practice.revision} token={token} question={question} number={number} practice={practice}
                  response={saved?.revision === practice.revision ? saved : undefined}
                  onBlur={() => void flush()} onChanged={poll}
                  renderVideo={() => renderVideo(question.id, `Solution to question ${number}`)}
                  onAnswer={(answer, feedback) => updateResponse(question.id, {
                    revision: practice.revision, answer, feedback,
                  }, practice.format !== "choice" && !feedback)} />;
              }} />
          ) : renderVideo(step.id, step.item.title || `Video ${index + 1}`)}
        </Stage>
      </div>
      <Card className="mt-5 flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
        <div className="min-w-0">
          {progress.finished && (
            <h2 ref={summary} tabIndex={-1} className="flex items-center gap-2 t-h2">
              <CheckCircle2 size={18} className="text-teal" aria-hidden /> Lesson complete
            </h2>
          )}
          {questions.length > 0 && <p className="t-small text-fg2">
            {progress.finished
              ? `${answered} answered · ${questions.length - answered} skipped`
              : `${answered} of ${questions.length} ${questions.length === 1 ? "question" : "questions"} answered`}
          </p>}
          <div role="status" className="t-small text-fg2">
            {saveStatus === "saving" && "Saving progress…"}
            {saveStatus === "failed" && (hasTutor ? "Progress couldn’t be saved." : "This browser couldn’t save your progress.")}
          </div>
          {saveStatus === "failed" && hasTutor && (
            <Button variant="ghost" onClick={() => void flush()}>Retry save</Button>
          )}
        </div>
        {!lastStep && <Button variant="secondary" onClick={() => goTo(index + 1)}>Next step</Button>}
        {lastStep && !progress.finished && <Button variant="secondary" onClick={finish}>Finish lesson</Button>}
      </Card>
    </div>
  );
}
