type ProblemBlock =
  | { text: string }
  | { rows: string[][]; alignments: ("left" | "center" | "right")[] };

function tableRow(source: string): string[] {
  const cells = [""];
  for (const token of source.trim().split(/(\$\$.*?\$\$|\$[^$]+\$|\\\||\|)/)) {
    if (token === "|") cells.push("");
    else cells[cells.length - 1] += token === "\\|" ? "|" : token;
  }
  if (cells.length === 1) return [];
  return cells.slice(cells[0] ? 0 : 1, cells.at(-1) ? cells.length : -1).map((cell) => cell.trim());
}

export function problemBlocks(text: string): ProblemBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: ProblemBlock[] = [];
  let start = 0;
  let i = 0;
  while (i + 1 < lines.length) {
    const header = tableRow(lines[i]);
    const rule = tableRow(lines[i + 1]);
    if (!header.length || header.length !== rule.length || !rule.every((cell) => /^:?-+:?$/.test(cell))) {
      i++;
      continue;
    }
    if (i > start) blocks.push({ text: lines.slice(start, i).join("\n") });

    const rows = [header];
    for (i += 2; i < lines.length; i++) {
      const row = tableRow(lines[i]);
      if (!row.length || row.length > header.length) break;
      rows.push(header.map((_, column) => row[column] ?? ""));
    }
    const alignments = rule.map((cell) => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : "left");
    blocks.push({ rows, alignments });
    start = i;
  }
  if (start === 0) return [{ text }];
  if (start < lines.length) blocks.push({ text: lines.slice(start).join("\n") });
  return blocks;
}
