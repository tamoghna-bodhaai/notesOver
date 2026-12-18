/**
 * Signature: a seedling that grows while a video is made, from one leaf (0-4 as it nears the end) to a bud.
 * Decorative: the line of text beside it says what is happening.
 */
const LEFT = "M0 0C-16 0-31-10-38-27C-18-29-4-17 0 0Z";
const RIGHT = "M0 0C16 0 31-10 38-27C18-29 4-17 0 0Z";
const LEAVES = [{ y: 152, d: LEFT }, { y: 124, d: RIGHT }, { y: 96, d: LEFT }, { y: 70, d: RIGHT }];
/** How much of the stem shows with 0-4 leaves. */
const STEM = [0.12, 0.34, 0.55, 0.78, 1];

export function GrowingSprout({ leaves, still = false, className = "" }: { leaves: number; /** Paused: no swaying. */ still?: boolean; className?: string }) {
  const n = Math.max(0, Math.min(4, leaves));
  return (
    <svg viewBox="50 24 140 168" className={className} aria-hidden>
      <path d="M56 182H184" stroke="var(--border-subtle)" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="120" cy="183" rx="28" ry="4.5" fill="var(--border-subtle)" />
      <path d="M120 182C120 152 117 132 120 106C122 86 121 62 120 42" pathLength={1} fill="none" stroke="var(--accent-blue)" strokeWidth="3" strokeLinecap="round"
        strokeDasharray="1 2" strokeDashoffset={1 - STEM[n]} className="transition-[stroke-dashoffset] duration-[1200ms] ease-smooth" />
      <g className={still ? undefined : "sprout-sway"}>
        {LEAVES.slice(0, n).map((l, i) => (
          <g key={l.y} transform={`translate(120 ${l.y})`}>
            <path d={l.d} className="sprout-leaf" style={{ transformOrigin: "0 0" }} fill={i === 3 ? "var(--marker)" : "var(--chip)"} stroke="var(--accent-blue)" strokeWidth="1.75" strokeLinejoin="round" />
          </g>
        ))}
      </g>
      {n === 4 && <circle cx="120" cy="42" r="6" fill="var(--accent-blue)" />}
    </svg>
  );
}
