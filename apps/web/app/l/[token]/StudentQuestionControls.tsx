"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button, MathText } from "@/components/ui";
import type { ExerciseQuestion } from "@/lib/lessonOrder";
import { MAX_STUDENT_ANSWER, type StudentQuestion, type StudentResponse } from "@/lib/studentPractice";

const feedbackText = {
  correct: "Correct.",
  incorrect: "That answer doesn’t match. Try again or review the solution.",
  unrecognized: "Enter a number using the units in the question, or use the solution to check your work.",
};

export function StudentQuestionControls({ token, preview, question, practice, number, response, onAnswer, onBlur, onChanged, renderVideo }: ({ token: string; preview?: never } | {
  token?: never;
  preview: { check: (answer: string) => StudentResponse["feedback"]; solution: string | null };
}) & {
  question: ExerciseQuestion;
  practice: StudentQuestion;
  number: number;
  response?: StudentResponse;
  onAnswer: (answer: string, feedback?: StudentResponse["feedback"]) => void;
  onBlur: () => void;
  onChanged: () => void;
  renderVideo: () => ReactNode;
}) {
  const [busy, setBusy] = useState<"check" | "solution" | null>(null);
  const [solution, setSolution] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState("");
  const answer = response?.answer ?? "";
  const solutionId = `student-solution-${question.id}`;
  const inputId = `student-answer-${question.id}`;
  const choices = practice.choices;
  const checkable = practice.format !== "written";
  const hasSolution = practice.hasSolution || question.ready;

  async function request(action: "check" | "solution") {
    setError("");
    if (preview) {
      if (action === "check") onAnswer(answer, preview.check(answer));
      else { setSolution(preview.solution); setRevealed(true); }
      return;
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/share/${token}/items/${question.id}/practice`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(action === "check" && { answer }), revision: practice.revision }),
      });
      if (res.status === 409 || res.status === 404) onChanged();
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Try again.");
        return;
      }
      if (action === "check") onAnswer(answer, data.feedback);
      else {
        setSolution(data.solution);
        setRevealed(true);
      }
    } catch {
      setError(action === "check" ? "Couldn’t check your answer. Try again." : "Couldn’t load the solution. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkable && answer.trim() && !busy) void request("check");
  }

  function toggleSolution() {
    if (revealed || solution !== null || !practice.hasSolution) setRevealed(!revealed);
    else void request("solution");
  }

  const field = "w-full rounded-lg border border-subtle bg-canvas px-3 py-2.5 text-base text-fg focus-visible:outline-2 focus-visible:outline-blue";
  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      {choices ? (
        <fieldset disabled={busy === "check"} className="space-y-2">
          <legend className="mb-2 t-small font-medium">Choose your answer<span className="sr-only"> to question {number}</span></legend>
          {choices.map((choice, index) => {
            const value = "ABCD"[index];
            return (
              <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 ${answer === value ? "border-blue bg-chip text-on-chip" : "border-subtle hover:bg-raised"}`}>
                <input type="radio" name={inputId} value={value} checked={answer === value} onChange={() => onAnswer(value)} className="size-4 shrink-0 accent-blue" />
                <MathText text={choice} className="min-w-0 break-words" />
              </label>
            );
          })}
        </fieldset>
      ) : (
        <div className="max-w-xl">
          <label htmlFor={inputId} className="mb-1.5 block t-small font-medium">Your answer<span className="sr-only"> to question {number}</span></label>
          {checkable ? (
            <input id={inputId} autoComplete="off" maxLength={MAX_STUDENT_ANSWER} value={answer} className={field}
              onChange={(event) => onAnswer(event.target.value)} onBlur={onBlur} readOnly={busy === "check"} />
          ) : (
            <textarea id={inputId} rows={3} maxLength={MAX_STUDENT_ANSWER} value={answer} className={field}
              onChange={(event) => onAnswer(event.target.value)} onBlur={onBlur} />
          )}
        </div>
      )}
      {(checkable || hasSolution) && (
        <div className="flex flex-wrap gap-2">
          {checkable && (
            <Button type="submit" disabled={!answer.trim() || !!busy}>
              {busy === "check" ? "Checking…" : "Check answer"}
            </Button>
          )}
          {hasSolution && (
            <Button type="button" variant="secondary" onClick={toggleSolution} disabled={!!busy}
              aria-controls={solutionId} aria-expanded={revealed} aria-label={`${revealed ? "Hide" : "Show"} solution to question ${number}`}>
              {busy === "solution" ? "Opening…" : revealed ? "Hide solution" : "Show solution"}
            </Button>
          )}
        </div>
      )}
      <div role="status" className={response?.feedback === "correct" ? "t-small font-medium text-teal" : "t-small text-fg2"}>
        {response?.feedback && feedbackText[response.feedback]}
      </div>
      {error && <p role="alert" className="t-small font-medium text-red">{error}</p>}
      {hasSolution && (
        <div id={solutionId} hidden={!revealed}>
          {revealed && <div className="space-y-3 rounded-xl border border-subtle bg-canvas p-4">
            {solution && <MathText text={solution} className="whitespace-pre-wrap break-words" />}
            {question.ready && renderVideo()}
          </div>}
        </div>
      )}
    </form>
  );
}
