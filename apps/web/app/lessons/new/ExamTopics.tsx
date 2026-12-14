"use client";

import { ExamFormat } from "./ExamFormat";
import { useState } from "react";
import { ChapterCard, TopicRow, type ChapterItem, type Picker } from "@/app/topics/TopicList";
import { subtopicKey, topicKey } from "@/lib/lessonOrder";
import { examOutline, examSelection, jeePapers } from "@/lib/exam-outline";

const references: Record<string, string> = {
  "JEE Main": "https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2026/10/20261024683680768.pdf",
  "NEET UG": "https://neet.nta.nic.in/document/syllabus-for-neet-ug-2026-examination/",
  GATE: "https://gate2026.iitg.ac.in/exam-papers-and-syllabus.html",
  "UPSC Civil Services (CSE)": "https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf",
  "CLAT UG": "https://consortiumofnlus.ac.in/clat-2027/ug-syllabus.html",
  SAT: "https://satsuite.collegeboard.org/practice/content-domains",
  CTET: "https://ctet.nic.in/archive/",
  "JEE Advanced": "https://jeeadv.ac.in/documents/IBEnglish_2026_1.pdf",
  "SSC CGL": "https://ssc.gov.in/api/attachment/uploads/masterData/Syllabus/CGL-syllabus-169635-.pdf",
  GRE: "https://www.ets.org/gre/test-takers/general-test/prepare/content/quantitative-reasoning.html",
  JLPT: "https://www.jlpt.jp/sp/e/guideline/testsections.html",
  "CFA Level I": "https://www.cfainstitute.org/programs/cfa-program/candidate-resources/level-i-exam",
  "BITSAT": "https://www.bitsadmission.com/FD/downloads/BITSAT-2026_brochure.pdf",
  "WBJEE": "https://wbjeeb.nic.in/wbjee/",
  "IISER Aptitude Test (IAT)": "https://app.iiseradmission.in/assets/pdfs/IB_IAT_2026_ENG.pdf",
  "NEST": "https://nestexam.in/docs/26/NEST2026_Brochure_Syllabus_Updated_12Jan2026.pdf",
  "CUET UG": "https://cuet.nta.nic.in/cuetug-2026-syllabus/",
  "CSIR UGC NET": "https://csirhrdg.res.in/Home/Index/1/Default/3485/78",
  "TOEFL iBT": "https://www.ets.org/toefl/test-takers/ibt/about/content.html?version=after-jan-2026",
  "GMAT": "https://www.mba.com/exams/gmat-exam/about/exam-content",
  "IELTS General Training": "https://www.ielts.org/take-a-test/test-types/ielts-general-training-test",
  "IELTS Academic": "https://www.ielts.org/take-a-test/test-types/ielts-academic-test",
  "UGC NET": "https://www.ugcnetonline.in/syllabus-new.php",
};

const referenceLabels: Record<string, string> = {
  "JEE Main": "2027 syllabus (PDF)",
  "SSC CGL": "2024 syllabus (PDF)",
  GRE: "Quantitative reasoning",
  CTET: "Bulletin archive",
  WBJEE: "Exam portal",
  SAT: "Test domains",
  "CLAT UG": "2027 syllabus",
};

export function ExamTopics({ exam, type, onChange }: { exam: string; type: string; onChange: (keys: Set<string>) => void }) {
  const reference = references[exam] ?? (["IOQM", "RMO", "INMO", "NSEP", "NSEC", "NSEB", "NSEA", "NSEJS",
    "INPhO", "INChO", "INBO", "INAO", "INJSO"].includes(exam) ? "https://olympiads.hbcse.tifr.res.in/syllabus/" : undefined);
  const [search, setSearch] = useState("");
  const [checked, setChecked] = useState(new Set<string>());
  const [extra, setExtra] = useState("");
  const query = search.trim().toLowerCase();
  const [paper, setPaper] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [closedResults, setClosedResults] = useState<string[]>([]);
  const sections = examOutline(exam, query, paper);
  const full = new Map(examOutline(exam, "", paper).map(section => [section.id, section]));
  const context = { board: "competitive", boardLabel: "Competitive", grade: 0, subject: type, subjectId: type, exam };
  function toggle(name: string) {
    const next = new Set(checked);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    update(next, extra);
  }
  function update(next: Set<string>, custom: string) {
    setChecked(next);
    setExtra(custom);
    onChange(examSelection(next, custom));
  }
  return <section className="grid gap-3" aria-label="Exam syllabus">
    <ExamFormat exam={exam} paper={paper} />
    <h3 className="t-h2">Syllabus</h3>
    <p className="t-small text-fg2">
      {exam === "JEE Main" ? "Based on the 2027 syllabus. Topics are grouped for teaching." :
        "Draft study outline. Subtopics may vary by paper and year. Check the official syllabus for your exam."}{" "}
      {reference && <a className="text-blue underline" href={reference} target="_blank" rel="noreferrer">{referenceLabels[exam] ?? "Official reference"}</a>}
    </p>
    {exam === "JEE Main" && <select aria-label="JEE Main paper" value={paper} onChange={e => setPaper(e.target.value)}
      className="h-10 rounded-lg border border-subtle bg-surface px-3">
      <option value="">All papers</option>
      {Object.keys(jeePapers).map(label => <option key={label}>{label}</option>)}
    </select>}
    <p className="t-small text-fg2">Ticking a topic adds its overview and all its subtopics. Each one becomes a separate video.</p>
    <input type="search" aria-label="Search syllabus" placeholder="Search subjects, topics and subtopics"
      className="w-full h-10 px-3.5 rounded-[8px] border border-subtle bg-surface t-small placeholder:text-fg3 focus:outline-none focus:border-fg3"
      value={search} onChange={e => { setSearch(e.target.value); setClosedResults([]); }} />
    {checked.size > 0 && <details className="rounded-lg border border-subtle p-3">
      <summary className="cursor-pointer t-small">{checked.size} selected across all filters · Review</summary>
      {[...checked].map(name => <button type="button" key={name} className="block text-left t-small py-2 text-blue"
        aria-label={`Remove ${name}`} onClick={() => toggle(name)}>× {name}</button>)}
    </details>}
    {!sections.length && <p role="status">No matches. Try another term or add your own below.</p>}
    <ul className="flex flex-col gap-2">
      {sections.map(({ id, title, topics }) => {
        const chapter: ChapterItem = { id, name: title, formative: false,
          topics: full.get(id)!.topics.map(({ topic, items }) => ({ name: topic, subtopics: items })) };
        // The shared rows use keys local to a card; a selection here is stored as its full "Subject — Topic — Subtopic" path.
        const paths = new Map(chapter.topics.flatMap(topic => {
          const path = `${title} — ${topic.name}`;
          return [[topicKey(topic.name), path] as const,
            ...topic.subtopics.map(name => [subtopicKey(topic.name, name), `${path} — ${name}`] as const)];
        }));
        const picker: Picker = {
          chapterId: id,
          picked: new Set([...paths].filter(([, path]) => checked.has(path)).map(([key]) => key)),
          toggle: (_, keys) => {
            const names = keys.map(key => paths.get(key)!);
            const all = names.every(name => checked.has(name));
            const next = new Set(checked);
            for (const name of names) {
              if (all) next.delete(name);
              else next.add(name);
            }
            update(next, extra);
          },
        };
        const isOpen = query ? !closedResults.includes(id) : open === id;
        // No select-all per subject: a whole subject can exceed the number of videos a lesson holds.
        return <ChapterCard key={id} name={title} meta={`${topics.length} topic${topics.length === 1 ? "" : "s"}`}
          count={picker.picked.size} open={isOpen}
          onToggle={() => {
            if (query) setClosedResults(closed => isOpen ? [...closed, id] : closed.filter(x => x !== id));
            else setOpen(isOpen ? null : id);
          }}>
          {topics.map(({ topic: name, items }) => {
            const topic = chapter.topics.find(t => t.name === name)!;
            return <TopicRow key={name} topic={topic} subtopics={items} chapter={chapter} context={context} picker={picker}
              reveal={items.length < topic.subtopics.length ? query : undefined} initiallyOpen={false} />;
          })}
        </ChapterCard>;
      })}
    </ul>
    <label className="grid gap-2">
      <span>Additional topics (optional)</span>
      <span className="t-small text-fg2">Enter one topic per line. Each selected or added topic gets its own video.</span>
      <textarea rows={3} maxLength={5000} value={extra} className="rounded-lg border border-subtle bg-surface p-3"
        onChange={e => update(checked, e.target.value)} />
    </label>
  </section>;
}
