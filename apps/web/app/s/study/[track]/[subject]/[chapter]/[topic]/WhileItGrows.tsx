"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, PlayCircle } from "lucide-react";
import { StudentQuestionControls } from "@/app/l/[token]/StudentQuestionControls";
import { useLessonProgress } from "@/app/l/[token]/useLessonProgress";
import { ExerciseDiagram } from "@/components/ExerciseDiagram";
import { LeafMeter } from "@/components/LeafMeter";
import { Button, Card, MathText } from "@/components/ui";
import type { UnitPage } from "@/lib/server/study";

/** The pipeline's stages as a student would say them. `stages` are the worker's own names. */
const STEPS = [
  { label: "Planning the lesson", stages: ["understanding", "planning"] },
  { label: "Writing the script", stages: ["script"] },
  { label: "Recording the voice", stages: ["voicing"] },
  { label: "Animating", stages: ["animating"] },
  { label: "Finishing up", stages: ["finalizing"] },
];
export const WAIT_QUESTIONS = 3;
type Video = UnitPage["video"];

/**
 * Signature: a video being made, drawn as a small vine that grows one leaf per step, with practice to do meanwhile.
 * While `practising`, it stays open even after the video is ready, so nobody loses a half-answered question.
 */
export function WhileItGrows({ page, practising, writing, busy, error, onPractise, onNewSet, onClose, onChanged }: {
  page: UnitPage; practising: boolean; /** Questions are being written. */ writing: boolean; busy: boolean; error: string | null;
  onPractise: () => void; onNewSet: () => void; onClose: () => void; onChanged: () => void;
}) {
  const { video, questions, token } = page;
  const step = Math.max(0, STEPS.findIndex((s) => s.stages.includes(video.stage ?? "")));
  const growing = video.status === "running";
  const status = growing ? STEPS[step].label : video.status === "done" ? "Your video is ready" : video.status === "failed" ? "This video didn’t finish" : "This video is paused";
  const details = video.id && (growing || video.status === "paused") && (
    <Link href={`/s/videos/${video.id}`} className="inline-flex min-h-11 items-center t-small font-medium text-blue hover:underline">{growing ? "See the details" : "Open the video"}</Link>
  );

  if (practising) {
    return (
      <Card className="overflow-hidden">
        <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 sm:px-6 ${video.status === "done" ? "bg-chip text-on-chip" : "border-b border-subtle"}`}>
          <p role="status" className="flex min-h-8 items-center gap-3 t-small font-medium">
            {growing ? <LeafMeter ready={step} total={STEPS.length} /> : video.status === "done" ? <CheckCircle2 size={18} aria-hidden /> : null}{status}
          </p>
          {questions.length === 0 && <Button variant="ghost" onClick={onClose}>{video.status === "done" ? "Watch now" : "Close practice"}</Button>}
        </div>
        <div className="p-5 sm:p-6">
          {questions.length > 0 && token && !writing
            ? <Runner key={`${questions[0].id}:${questions[0].practice.revision}`} token={token} questions={questions} video={video} busy={busy} onNewSet={onNewSet} onClose={onClose} onChanged={onChanged} />
            : error ? null : <p role="status" className="flex items-center gap-2 t-small text-fg2"><Loader2 size={16} className="animate-spin text-blue motion-reduce:animate-none" aria-hidden />Writing your questions. This can take up to a minute.</p>}
          {error && <div className="mt-3 flex flex-wrap items-center gap-3"><p role="alert" className="t-small text-red">{error}</p><Button variant="secondary" disabled={busy} onClick={onNewSet}>Try again</Button></div>}
        </div>
      </Card>
    );
  }

  return (
    <Card className="grid gap-6 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center sm:p-6">
      <div>
        <h2 className="t-h2">{growing ? "Your video is growing" : status}</h2>
        {growing && <p role="status" className="sr-only">{STEPS[step].label}</p>}
        <ol className="mt-3">
          {STEPS.map((s, i) => {
            const done = i < step, now = i === step;
            return (
              <li key={s.label} aria-current={now ? "step" : undefined} className={`relative flex h-9 items-center pl-8 t-small ${now ? "font-semibold text-fg" : done ? "text-fg2" : "text-fg3"}`}>
                {i < STEPS.length - 1 && <span aria-hidden className={`absolute left-[11px] top-[18px] h-9 w-[2px] ${done ? "bg-blue" : "bg-subtle"}`} />}
                <span aria-hidden className={`absolute left-[4px] top-[13px] h-[10px] w-[16px] rounded-[10px_0_10px_0] ${i % 2 ? "-scale-x-100" : ""}`}>
                  <span className={`block size-full rounded-[inherit] ${done ? "bg-blue" : now ? `border border-blue bg-[var(--marker)] ${growing ? "vine-bud" : ""}` : "border-2 border-subtle bg-surface"}`} />
                </span>
                {s.label}{done && <span className="sr-only"> (done)</span>}
              </li>
            );
          })}
        </ol>
        {details}
      </div>
      <div className="rounded-[16px] bg-canvas p-5">
        <p className="font-medium">{growing ? "Practise while you wait" : "Practise in the meantime"}</p>
        <p className="mt-1 t-small text-fg2">{growing ? "It takes a few minutes. You can leave, and we’ll tell you when it’s ready." : "Open the video to carry on making it."} Practice doesn’t use your videos.</p>
        <Button className="mt-4" disabled={busy} onClick={onPractise}>{questions.length ? `Practise your ${questions.length} questions` : `Try ${WAIT_QUESTIONS} questions`}</Button>
      </div>
    </Card>
  );
}

/** The topic's practice set, one question at a time. Answers save to the same place as the Practice tab. */
function Runner({ token, questions, video, busy, onNewSet, onClose, onChanged }: {
  token: string; questions: UnitPage["questions"]; video: Video; busy: boolean; onNewSet: () => void; onClose: () => void; onChanged: () => void;
}) {
  const { progress, loadFailed, saveStatus, updateResponse, flush, retryLoad } = useLessonProgress(token, true);
  const [at, setAt] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) heading.current?.focus(); }, [at]);

  if (!progress) {
    return loadFailed ? <div className="flex flex-wrap items-center gap-3"><p role="alert" className="t-small text-fg2">Couldn’t load your answers.</p><Button variant="secondary" onClick={retryLoad}>Try again</Button></div>
      : <p role="status" className="t-small text-fg2">Opening your practice…</p>;
  }
  const saved = (q: UnitPage["questions"][number]) => { const r = progress.responses?.[q.id]; return r?.revision === q.practice.revision ? r : undefined; };
  const isAnswered = (q: UnitPage["questions"][number]) => Boolean(saved(q)?.answer.trim());
  const total = questions.length;
  const answered = questions.filter(isAnswered).length;
  const checkable = questions.filter((q) => q.practice.format !== "written");
  const right = checkable.filter((q) => saved(q)?.feedback === "correct").length;
  // Opens on the first question without an answer, and stays there while it's being answered. `total` is the summary after the last one.
  start.current ??= Math.max(0, questions.findIndex((q) => !isAnswered(q)));
  const index = at ?? start.current;
  const go = (n: number) => { moved.current = true; void flush(); setAt(n); };
  // Save first, so the Practice tab opens with the latest answers.
  const close = async () => { await flush(); onClose(); };
  const leave = <Button variant={video.status !== "done" ? "ghost" : index >= total ? "primary" : "secondary"} onClick={() => void close()}>{video.status === "done" ? <><PlayCircle size={18} aria-hidden />Watch your video</> : "Close practice"}</Button>;
  const unsaved = saveStatus === "failed" && <p role="alert" className="mt-3 t-small text-red">Your answers couldn’t be saved. <button type="button" className="font-medium text-blue hover:underline" onClick={() => void flush()}>Try again</button></p>;

  if (index >= total) {
    return (
      <div>
        <h3 ref={heading} tabIndex={-1} className="t-h1 outline-none">{answered === total ? "That’s the set done" : `${answered} of ${total} answered`}</h3>
        <p className="mt-1 text-fg2">{[
          checkable.length > 0 && (checkable.length < total ? `${right} of ${checkable.length} checked answers right.` : `${right} of ${total} right.`),
          checkable.length < total && "Compare your written work with the solutions.",
          right < checkable.length && "Go back over them, or try new ones.",
        ].filter(Boolean).join(" ")}</p>
        {unsaved}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => go(0)}>Go over them again</Button>
          <Button variant="secondary" disabled={busy} onClick={onNewSet}>{WAIT_QUESTIONS} new questions</Button>
          {leave}
        </div>
      </div>
    );
  }

  const q = questions[index];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 ref={heading} tabIndex={-1} className="t-small font-medium text-fg2 outline-none">Question {index + 1} of {total}</h3>
        <span className="flex items-center gap-3 t-caption tabular-nums text-fg2"><LeafMeter ready={answered} total={total} />{answered} answered</span>
      </div>
      <MathText text={q.text} className="mt-3 block whitespace-pre-wrap break-words text-[16px] leading-6" />
      {q.figure && <ExerciseDiagram figure={q.figure} />}
      <StudentQuestionControls key={`${q.id}:${q.practice.revision}`} token={token} question={{ ...q, ready: false }} number={index + 1} practice={q.practice} response={saved(q)}
        onBlur={() => void flush()} onChanged={onChanged} renderVideo={() => null}
        onAnswer={(answer, feedback) => updateResponse(q.id, { revision: q.practice.revision, answer, feedback }, q.practice.format !== "choice" && !feedback)} />
      {unsaved}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-subtle pt-4">
        {index > 0 && <Button variant="secondary" onClick={() => go(index - 1)}><ArrowLeft size={16} aria-hidden />Back</Button>}
        <Button variant="secondary" onClick={() => go(index + 1)}>{index === total - 1 ? "Finish" : isAnswered(q) ? "Next question" : "Skip"}<ArrowRight size={16} aria-hidden /></Button>
        <span className="ml-auto">{leave}</span>
      </div>
    </div>
  );
}
