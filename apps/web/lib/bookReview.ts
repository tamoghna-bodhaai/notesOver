import type { CorpusSection } from "./corpus";

export const kinds = { concept: "Concept", example: "Solved example", exercise: "Exercise", activity: "Activity", summary: "Summary" };

// Keep TeX (especially matrix row separators) verbatim.
const math = /(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g;
export function paragraphs(text: string, kind: CorpusSection["kind"]) {
  const blocks = [""];
  text.split(math).forEach((part, i) => {
    if (i % 2) { blocks[blocks.length - 1] += part; return; }
    let prose = part.replace(/\\n(?=\\n|[^a-z]|$)/g, "\n").replace(/[ \t]+(?=\((?:[ivx]+|[a-h])\)\s)/g, "\n");
    if (kind === "exercise") prose = prose.replace(/[ \t]+(?=\d+\.\s+[A-Z])/g, "\n\n");
    if (kind === "example") prose = prose.replace(/(^|\s)(Solution|Given|Final answer|Answer)\b[:.]?[ \t]*/g, "\n\n$2\n\n");
    prose.split(/\n\s*\n/).forEach((p, j) => {
      if (j) blocks.push(p);
      else blocks[blocks.length - 1] += p;
    });
  });
  return blocks.map(p => p.trim()).filter(Boolean);
}

export function checkSection(s: CorpusSection, text: string) {
  const issues: string[] = [];
  if (!text.trim() && !s.figureCount) issues.push("No extracted content");
  if (/\[figure\b/i.test(text) && !s.figureCount) issues.push("Figure mentioned without an image");
  if (/\\n\\n|�/.test(text)) issues.push("Possible formatting error");
  if ((text.match(/(?<!\\)\$/g)?.length ?? 0) % 2 ||
      (text.match(/\\begin\{/g)?.length ?? 0) !== (text.match(/\\end\{/g)?.length ?? 0)) issues.push("Check equation delimiters");
  return issues;
}

export function matchesSection(s: CorpusSection, text: string, query: string) {
  const term = query.trim().toLowerCase();
  const page = /^(?:p\.?|page)\s*(\d+)$/.exec(term);
  if (page) return s.pageStart > 0 && s.pageStart <= +page[1] && s.pageEnd >= +page[1];
  return !term || [s.heading, s.summary, text].some(value => value.toLowerCase().includes(term));
}
