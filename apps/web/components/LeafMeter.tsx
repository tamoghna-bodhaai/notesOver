/**
 * Signature progress for a lesson: a short vine of leaves, one per video
 * (scaled down to at most 12), green once ready. Same leaf as the Chapter vine.
 * Decorative: the row text beside it already states the count.
 */
const MAX_LEAVES = 12;

export function LeafMeter({ ready, total, className = "" }: { ready: number; total: number; className?: string }) {
  if (!total) return null;
  const leaves = Math.min(total, MAX_LEAVES);
  const grown = ready >= total ? leaves : Math.min(leaves - 1, Math.round((ready / total) * leaves));
  const complete = ready >= total;
  return (
    <span aria-hidden className={`relative inline-flex items-center gap-[3px] ${className}`}>
      <span className={`absolute inset-x-0 top-1/2 h-px -translate-y-1/2 ${complete ? "bg-blue/50" : "bg-fg3/25"}`} />
      {Array.from({ length: leaves }, (_, i) => (
        <span key={i}
          className={`relative h-[7px] w-[11px] rounded-[7px_0_7px_0] transition-colors duration-300 ${i % 2 ? "-translate-y-[3px]" : "translate-y-[3px] -scale-x-100"} ${
            i < grown ? "bg-blue" : "border border-fg3/45 bg-surface"}`} />
      ))}
    </span>
  );
}
