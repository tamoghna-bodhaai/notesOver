"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Stage } from "@/components/LessonStage";
import { LessonVideo } from "@/components/LessonVideo";
import { ExerciseWorksheet } from "@/components/ExerciseWorksheet";
import type { LessonStep } from "@/lib/lessonOrder";

export function SharedPlayer({ token, title, steps, hasTutor }: { token: string; title: string; steps: LessonStep[]; hasTutor: boolean }) {
  const router = useRouter();
  const poll = useCallback(() => router.refresh(), [router]);
  const [stepId, setStepId] = useState(steps[0].id);
  const i = Math.max(0, steps.findIndex((step) => step.id === stepId));
  const step = steps[i];
  const renderVideo = (itemId: string, videoTitle: string) => hasTutor
    ? <LessonVideo key={itemId} token={token} itemId={itemId} title={videoTitle} />
    : <video key={itemId} src={`/api/share/${token}/items/${itemId}`} controls playsInline aria-label={videoTitle} className="w-full rounded-[10px] bg-black aspect-video" />;
  return (
    <div className="mt-2">
      <Stage title={title} steps={steps} i={i} setI={(index) => setStepId(steps[index].id)}>
        {step.kind === "exercise" ? (
          <ExerciseWorksheet key={step.id} title={step.title} questions={step.questions}
            renderSolution={(question, label) => renderVideo(question.id, label)}
            poll={poll} />
        ) : renderVideo(step.id, step.item.title || `Video ${i + 1}`)}
      </Stage>
    </div>
  );
}
