"use client";

import { useState } from "react";
import subjects from "@/lib/exam-subjects.json";
import syllabuses from "@/lib/exam-syllabuses.json";

const references: Record<string, string> = {
  "JEE Main": "https://jeemain.nta.nic.in/documents/",
  "NEET UG": "https://neet.nta.nic.in/document/syllabus-for-neet-ug-2026-examination/",
  GATE: "https://gate2026.iitg.ac.in/exam-papers-and-syllabus.html",
  "UPSC Civil Services (CSE)": "https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf",
  "CLAT UG": "https://clat2026.consortiumofnlus.ac.in/clat-2026/ug-syllabus.html",
  SAT: "https://satsuite.collegeboard.org/practice/content-domains",
  CTET: "https://ctet.nic.in/archive/",
  "UGC NET": "https://www.ugcnetonline.in/syllabus-new.php",
};

export function ExamTopics({ exam, onChange }: { exam: string; onChange: (keys: Set<string>) => void }) {
  const [search, setSearch] = useState("");
  const [checked, setChecked] = useState(new Set<string>());
  const [extra, setExtra] = useState("");
  const query = search.trim().toLowerCase();
  const sections = syllabuses[exam as keyof typeof syllabuses].map(id => {
    const { title, topics } = subjects[id as keyof typeof subjects];
    return { title, topics: topics.filter(topic => (title + " " + topic).toLowerCase().includes(query)) };
  }).filter(section => section.topics.length);
  function update(next: Set<string>, custom: string) {
    setChecked(next);
    setExtra(custom);
    const names = [...next, ...custom.split("\n").map(line => line.trim()).filter(Boolean)];
    onChange(new Set(names.map(name => "topic:" + name)));
  }
  return <section className="grid gap-3" aria-label="Exam syllabus">
    <h3 className="t-h2">Syllabus</h3>
    <p className="t-small text-fg2">
      Draft outline across papers and streams. Choose topics for your paper and check the current exam notice for full coverage.{" "}
      {references[exam] && <a className="text-blue underline" href={references[exam]} target="_blank" rel="noreferrer">Official reference</a>}
    </p>
    <input type="search" aria-label="Search syllabus" placeholder="Search subjects and topics"
      className="h-10 rounded-lg border border-subtle bg-surface px-3" value={search} onChange={e => setSearch(e.target.value)} />
    {!sections.length && <p role="status">No matching topics. Try another term or add your own below.</p>}
    {sections.map(({ title, topics }) => {
      const count = [...checked].filter(key => key.startsWith(title + " — ")).length;
      return <details key={title + Boolean(query)} open={Boolean(query)}
        className="rounded-xl border border-subtle bg-surface px-4">
        <summary className="cursor-pointer py-3 font-medium">{title}
          <span className="ml-2 t-small text-fg2">{topics.length} {query ? "matches" : "topics"}{count ? ` · ${count} selected` : ""}</span>
        </summary>
        <div className="grid sm:grid-cols-2 gap-x-4 pb-3">
          {topics.map(topic => {
            const key = title + " — " + topic;
            return <label key={key} className="flex cursor-pointer gap-2 py-2 t-small">
              <input type="checkbox" className="size-4 shrink-0" checked={checked.has(key)} onChange={e => {
                const next = new Set(checked);
                if (e.target.checked) next.add(key);
                else next.delete(key);
                update(next, extra);
              }} />
              {topic}
            </label>;
          })}
        </div>
      </details>;
    })}
    <label className="grid gap-2">
      <span>Additional topics (optional)</span>
      <span className="t-small text-fg2">Enter one topic per line. Each selected or added topic gets its own video.</span>
      <textarea rows={3} maxLength={5000} value={extra} className="rounded-lg border border-subtle bg-surface p-3"
        onChange={e => update(checked, e.target.value)} />
    </label>
  </section>;
}
