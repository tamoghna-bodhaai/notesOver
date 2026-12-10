/** Repair escaped line breaks left in parsed extraction results. Preserve math and code spans. */
export function normalizeProblemText(text: string): string {
  return text.replace(/\$\$[\s\S]+?\$\$|\$[^$]+\$|(`+)[\s\S]*?\1|(?<!\\)(?:\\r)?\\n(?![a-z])/g,
    (token) => token.startsWith("\\") ? "\n" : token);
}

/** Put an ordered set of lettered choices on separate lines, including legacy one-line extracts. */
export function formatProblemStatement(text: string): string {
  const normalized = normalizeProblemText(text);
  const options = [...normalized.matchAll(/\$\$[\s\S]+?\$\$|\$[^$]+\$|(?<!\w)\(([A-E])\)(?=\s|\$)/g)]
    .filter((match) => match[1]);
  if (options.length < 2 || options.some((match, i) => match[1] !== "ABCDE"[i])) return normalized;

  const stem = normalized.slice(0, options[0].index).trimEnd();
  const choices = options.map((match, i) => normalized.slice(match.index, options[i + 1]?.index).trim());
  return stem ? stem + "\n\n" + choices.join("\n") : choices.join("\n");
}
