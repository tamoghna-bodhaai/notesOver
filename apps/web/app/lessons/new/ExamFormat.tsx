import formats from "@/lib/exam-formats.json";

type Paper = {
  title: string;
  sections: Record<string, number>;
  unit?: string;
  url: string;
};

export function ExamFormat({ exam, paper }: { exam: string; paper: string }) {
  const papers = formats[exam as keyof typeof formats] as Paper[];
  const shown = paper ? papers.filter(item => item.title.startsWith(paper)) : papers;
  const url = papers[0].url;
  return <details className="rounded-xl border border-subtle bg-surface px-4">
    <summary className="cursor-pointer py-3 font-medium">
      Format <span className="ml-2 t-small text-fg2">Paper structure and scoring</span>
    </summary>
    <p className="t-small text-fg2">
      {exam} · Approximate guide. Check the official notice for your year, level and stream.{" "}
      {url && <a className="text-blue underline" href={url} target="_blank" rel="noreferrer">Exam authority ↗</a>}
    </p>
    {shown.map(({ title, sections, unit }) => {
      const rows = Object.entries(sections);
      const total = rows.reduce((sum, [, value]) => sum + value, 0);
      const separate = unit === "section maximum";
      const weight = unit === "%";
      return <section key={title} className="my-4 border-t border-subtle pt-3 t-small">
        <h4 className="font-medium">{title}</h4>
        <p className="my-3 text-fg2">{separate ? "Maximum score per section" : weight ? "Approximate weight" : exam === "SAT" ? "1,600 possible points" : `${total} marks available`}</p>
        <ul className="grid gap-3">
          {rows.map(([label, value]) => <li key={label} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
            <span>{label}</span>
            <span className="font-medium tabular-nums">{value}{weight ? "%" : ""}</span>
            {!separate && rows.length > 1 && <div aria-hidden className="col-span-2 h-1.5 rounded-full bg-raised">
              <div className="h-full rounded-full bg-blue" style={{ width: `${value / total * 100}%` }} />
            </div>}
          </li>)}
        </ul>
      </section>;
    })}
    {shown.some(item => item.title.includes("MCQ")) && <p className="mb-4 t-small text-fg2">MCQ means multiple-choice question. A minus sign shows the penalty for a wrong answer.</p>}
  </details>;
}
