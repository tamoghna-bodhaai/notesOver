"use client";

import { useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { examGroups, examSections, popularExams } from "@/lib/competitive";
import { NewLessonForm } from "./NewLessonForm";

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const POPULAR = "Popular";
const EXAM_COUNT = examGroups.reduce((n, g) => n + g.exams.length, 0);

/** Exam picker: browse one category at a time, or search across all of them. */
export function Competitive() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(POPULAR);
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
  const searching = Boolean(query.trim());
  const q = normalize(query);
  const shown = searching
    ? examGroups.map(({ type, exams }) => ({
      type, exams: q ? exams.filter(name => normalize(type).includes(q) || normalize(name).includes(q)) : [],
    })).filter(g => g.exams.length)
    : category === POPULAR ? [{ type: POPULAR, exams: popularExams }] : examGroups.filter(g => g.type === category);
  const total = shown.reduce((n, g) => n + g.exams.length, 0);
  const browse = (type: string) => { setCategory(type); setQuery(""); };
  const pick = (exam: string) => {
    select({ type: examGroups.find(g => g.exams.includes(exam))!.type, exam });
    window.scrollTo(0, 0);
  };
  const railItem = (type: string, count: number) => {
    const active = !searching && type === category;
    return <button key={type} type="button" aria-pressed={active} onClick={() => browse(type)}
      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left t-small transition-colors ${active ? "bg-chip text-on-chip font-medium" : "text-fg2 hover:bg-raised hover:text-fg"}`}>
      <span className="min-w-0 flex-1">{type}</span>
      <span className={`font-mono text-[12px] tabular-nums ${active ? "" : "text-fg3"}`} aria-label={`${count} exams`}>{count}</span>
    </button>;
  };

  return <section className="mt-5">
    <div className="relative">
      <Search size={18} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg3" />
      <input type="search" className="h-11 w-full rounded-lg border border-subtle bg-surface pl-10 pr-3 t-small placeholder:text-fg3"
        placeholder={`Search all ${EXAM_COUNT} exams`} aria-label="Search exams" value={query} onChange={e => setQuery(e.target.value)} />
    </div>
    {/* Below lg there is no room for the rail, so the same categories sit in a select. */}
    <select className="mt-3 h-11 w-full rounded-lg border border-subtle bg-surface px-3 t-small lg:hidden" aria-label="Exam category"
      value={searching ? "" : category} onChange={e => browse(e.target.value)}>
      {searching && <option value="" disabled>All categories</option>}
      <option>{POPULAR}</option>
      {examSections.map(section => <optgroup key={section.label} label={section.label}>
        {section.types.map(type => <option key={type}>{type}</option>)}
      </optgroup>)}
    </select>

    <p role="status" className={searching ? "mt-4 t-small text-fg2" : "sr-only"}>
      {searching
        ? total ? `${total} ${total === 1 ? "exam matches" : "exams match"} “${query.trim()}”` : `Nothing matches “${query.trim()}”. Try another name or browse a category.`
        : `${category}, ${total} exams`}
    </p>

    <div className="mt-6 lg:grid lg:grid-cols-[272px_minmax(0,1fr)] lg:items-start lg:gap-8">
      <nav aria-label="Exam categories" className="hidden lg:block">
        {railItem(POPULAR, popularExams.length)}
        {examSections.map(section => <div key={section.label} role="group" aria-label={section.label} className="mt-4">
          <p className="mb-1 px-3 t-caption text-fg3" aria-hidden>{section.label}</p>
          {section.types.map(type => railItem(type, examGroups.find(g => g.type === type)!.exams.length))}
        </div>)}
      </nav>
      {/* Sticky with its own scroll, so a category low in the rail still opens at its first exam. The padding keeps focus rings unclipped. */}
      <div key={searching ? "search" : category} className="lg:sticky lg:top-5 lg:-m-1 lg:max-h-[calc(100dvh-40px)] lg:overflow-y-auto lg:p-1">
        <div className="grid gap-6">
          {shown.map(({ type, exams }) => <section key={type} aria-label={type}>
            <h2 className="t-h2 mb-3">{type}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">{exams.map(exam => <li key={exam}>
              <button type="button" onClick={() => pick(exam)}
                className="group flex h-full min-h-11 w-full items-center gap-2 rounded-2xl border border-subtle bg-surface px-4 py-2.5 text-left t-small font-medium transition-colors hover:border-blue hover:text-blue">
                <span className="min-w-0 flex-1">{exam}</span>
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-fg3 group-hover:text-blue" />
              </button>
            </li>)}</ul>
          </section>)}
        </div>
      </div>
    </div>
  </section>;
}
