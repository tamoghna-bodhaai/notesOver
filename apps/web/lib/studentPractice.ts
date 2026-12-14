import { z } from "zod";
import type { LessonStep } from "./lessonOrder";

export const MAX_STUDENT_ANSWER = 2000;
export const responseSchema = z.object({
  revision: z.string().max(40),
  answer: z.string().max(MAX_STUDENT_ANSWER),
  feedback: z.enum(["correct", "incorrect", "unrecognized"]).optional(),
});

export const progressSchema = z.object({
  stepId: z.string().max(48).optional(),
  finished: z.literal(true).optional(),
  responses: z.record(z.uuid(), responseSchema).optional(),
  /** Video steps the student has opened, by lesson item id. */
  watched: z.record(z.uuid(), z.literal(true)).optional(),
  /** Study videos: which twentieths have played, one bit each (lib/study.ts). */
  played: z.record(z.uuid(), z.number().int().min(0).max(0xfffff)).optional(),
});

export type StudentResponse = z.infer<typeof responseSchema>;
export type StudentProgress = z.infer<typeof progressSchema>;
export type StudentQuestion = {
  revision: string;
  format: "choice" | "number" | "written";
  choices?: string[];
  hasSolution: boolean;
};

export function mergeProgress(current: StudentProgress, patch: StudentProgress): StudentProgress {
  const merged: StudentProgress = { ...current, ...patch, responses: { ...current.responses, ...patch.responses } };
  if (current.watched || patch.watched) merged.watched = { ...current.watched, ...patch.watched };
  if (current.played || patch.played) merged.played = { ...current.played, ...patch.played };
  return merged;
}

/** Answered = has text for the question's current revision. */
export function answeredCount(questions: { id: string; practice?: { revision: string } }[], progress: StudentProgress) {
  return questions.filter((q) => {
    const r = progress.responses?.[q.id];
    return Boolean(r && r.revision === q.practice?.revision && r.answer.trim());
  }).length;
}

const stepTitle = (step: LessonStep, i: number) => step.kind === "exercise" ? step.title : step.item.title || `Video ${i + 1}`;

/** Dashboard numbers for one lesson: videos opened, questions answered, and where to resume. */
export function summarize(steps: LessonStep[], progress: StudentProgress) {
  const videos = steps.filter((s) => s.kind === "video");
  const questions = steps.flatMap((s) => s.kind === "exercise" ? s.questions : []);
  const watched = videos.filter((v) => progress.watched?.[v.id]).length;
  const answered = answeredCount(questions, progress);
  const total = videos.length + questions.length;
  const percent = progress.finished ? 100 : total ? Math.round(((watched + answered) / total) * 100) : 0;
  const i = steps.findIndex((s) => s.id === progress.stepId);
  return { videos: videos.length, watched, questions: questions.length, answered, finished: Boolean(progress.finished), percent, resumeTitle: i >= 0 ? stepTitle(steps[i], i) : null };
}

