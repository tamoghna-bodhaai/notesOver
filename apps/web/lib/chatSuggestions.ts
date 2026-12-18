export const MAX_SUGGESTION = 80;

/** Used when nothing could be written for the chat, so a finished video always has something to try next. */
export const AFTER_VIDEO = ["Make it slower and more detailed", "Make a shorter version", "Explain the key step in text"];

/** Up to three different short messages from a model's reply. They go into a plain text box, so anything with LaTeX or line breaks is dropped. */
export function parseSuggestions(out: unknown): string[] {
  const list = (out as { suggestions?: unknown } | null)?.suggestions;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return list.flatMap((s) => {
    const text = typeof s === "string" ? s.trim().replace(/^["“]|["”]$/g, "") : "";
    const key = text.toLowerCase();
    if (!text || text.length > MAX_SUGGESTION || /[$\\\n]/.test(text) || seen.has(key)) return [];
    seen.add(key);
    return [text];
  }).slice(0, 3);
}

/** Whether the latest reply is worth offering a video of. Anything but a clear yes means no. */
export function parseOfferVideo(out: unknown): boolean {
  return (out as { video?: unknown } | null)?.video === true;
}

/** The suggestion to show for what's typed: the chosen one in an empty box, else the first that continues the text. */
export function completionFor(text: string, suggestions: string[], index = 0): string | null {
  if (!suggestions.length) return null;
  if (!text) return suggestions[index % suggestions.length];
  const typed = text.toLowerCase();
  return suggestions.find((s) => s.length > text.length && s.toLowerCase().startsWith(typed)) ?? null;
}
