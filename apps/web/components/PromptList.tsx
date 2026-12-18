/** Example requests as plain text, so they stay quieter than the composer. Picking one fills the composer to edit before sending. */
export function PromptList({ items, onPick, label = "Example requests", columns = false }: { items: string[]; onPick: (text: string, index: number) => void; label?: string; /** Two columns where there's room. */ columns?: boolean }) {
  return (
    <div role="group" aria-label={label} className={`grid gap-x-6 ${columns ? "sm:grid-cols-2" : ""}`}>
      {items.map((text, i) => (
        <button key={text} type="button" onClick={() => onPick(text, i)}
          className="min-h-11 rounded-[12px] px-2.5 py-1.5 text-left t-small text-fg2 transition-colors hover:bg-raised hover:text-fg md:min-h-9">{text}</button>
      ))}
    </div>
  );
}
