"use client";

import { useState } from "react";
import { examGroups } from "@/lib/competitive";
import { NewLessonForm } from "./NewLessonForm";

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function Competitive() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, select] = useState<{ type: string; exam: string }>();
  if (selected) {
    const { type, exam } = selected;
    return <section className="mt-6">
      <button className="text-blue t-small hover:underline" onClick={() => select(undefined)}>← Change exam</button>
      <h2 className="t-h2 mt-3">{exam}</h2>
      <p className="t-small text-fg2 mb-5">{type}</p>
      <NewLessonForm board="competitive" grade={0} subject={type} units={[]} exam={exam}
        context={{ board: "competitive", boardLabel: "Competitive", grade: 0, subject: type, subjectId: type }} />
    </section>;
  }
  const results = examGroups.filter(g => !filter || g.type === filter).map(({ type, exams }) => ({
    type, exams: exams.filter(name => normalize(type).includes(normalize(query)) || normalize(name).includes(normalize(query))),
  })).filter(g => g.exams.length);
  const field = "min-w-0 flex-1 h-10 rounded-lg border border-subtle bg-surface px-3 t-small";
  return <section className="mt-5">
    <div className="grid gap-3 sm:grid-cols-2">
      <input type="search" className={field} placeholder="Search exams or types" aria-label="Search exams or types" value={query} onChange={e => setQuery(e.target.value)} />
      <select className={field} aria-label="Exam type" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">All exam types</option>
        {examGroups.map(g => <option key={g.type}>{g.type}</option>)}
      </select>
    </div>
    <p role="status" className="mt-3 t-small text-fg2">{results.length ? `${results.flatMap(g => g.exams).length} exams · Choose an exam to browse its syllabus` : "No matches. Try another name or exam type."}</p>
    {results.map(({type, exams}) => <section key={type} className="mt-6">
      <h2 className="font-medium mb-2">{type}</h2>
      <div className="flex flex-wrap gap-2">{exams.map(exam =>
        <button key={exam} className="rounded-lg border border-subtle bg-surface px-3 py-2 t-small hover:border-blue hover:text-blue" onClick={() => { select({type, exam}); window.scrollTo(0, 0); }}>{exam}</button>
      )}</div>
    </section>)}
  </section>;
}
