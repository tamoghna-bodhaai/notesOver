"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button, Card, MathText } from "@/components/ui";
import { ExerciseDiagram } from "@/components/ExerciseDiagram";
import type { ExerciseQuestion } from "@/lib/lessonOrder";

/** Solutions still being made are left out rather than shown as pending: this sheet is projected to a class or opened by students. */
export function ExerciseWorksheet({ title, questions, renderSolution, renderPractice, poll }: {
  title: string;
  questions: ExerciseQuestion[];
  renderSolution: (question: ExerciseQuestion, label: string) => ReactNode;
  renderPractice?: (question: ExerciseQuestion, number: number) => ReactNode;
  /** Re-fetches the lesson; called every 30 s while any solution is still being made. */
  poll?: () => void;
}) {
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);
  const waiting = questions.some((question) => !question.ready);
  useEffect(() => {
    if (!waiting || !poll) return;
    const timer = setInterval(poll, 30_000);
    return () => clearInterval(timer);
  }, [waiting, poll]);
  return (
    <Card className="p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="t-h2">{title}</h2>
          <p className="mt-1 t-small text-fg2">{renderPractice
            ? "Try the questions here or work them out on paper."
            : "Try these questions on paper before opening the solutions."}</p>
        </div>
      </header>
      <ol className="mt-4 divide-y divide-subtle">
        {questions.map((question, index) => {
          const open = question.ready && openQuestion === question.id;
          const number = index + 1;
          const solutionId = `solution-${question.id}`;
          return (
            <li key={question.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-4">
              <span aria-hidden className="font-medium tabular-nums">{number}.</span>
              <div className="min-w-0">
                <MathText text={question.text} className="whitespace-pre-wrap break-words" />
                {question.figure && <ExerciseDiagram figure={question.figure} />}
                {renderPractice?.(question, number)}
                {!renderPractice && question.ready && <div className="mt-3">
                  {(
                    <Button variant="secondary" aria-expanded={open} aria-controls={solutionId}
                      aria-label={`${open ? "Hide" : "Show"} solution to question ${number}`}
                      onClick={() => setOpenQuestion(open ? null : question.id)}>
                      {open ? "Hide solution" : "Show solution"}
                    </Button>
                  )}
                </div>}
                {!renderPractice && question.ready && (
                  <div id={solutionId} hidden={!open} className="mt-3">
                    {open && renderSolution(question, `Solution to question ${number}`)}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
