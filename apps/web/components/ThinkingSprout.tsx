import { useState, type CSSProperties } from "react";

const LOOP_MS = 2400; // matches the think* animations in globals.css

/**
 * Signature "thinking" loader: a seed sprouts a stem and two leaves, then folds
 * back and starts again. Decorative: the label beside it carries the meaning.
 * Every sprout follows the same clock, so those on screen grow together and one that remounts doesn't restart.
 */
export function ThinkingSprout({ size = 20, className = "" }: { size?: number; className?: string }) {
  const [delay] = useState(() => `-${Date.now() % LOOP_MS}ms`);
  return (
    <svg style={{ "--think-delay": delay } as CSSProperties} width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden>
      <path className="think-stem" d="M12 20.5C12 17 11.8 14 12 11.5" pathLength={1} stroke="var(--accent-blue)" strokeWidth="1.75" strokeLinecap="round" />
      <path className="think-leaf-1" d="M12 15.5C8 15.7 4.6 13.2 4 9 8.4 8.8 11.6 11.4 12 15.5Z" fill="var(--accent-blue)" />
      <path className="think-leaf-2" d="M12 11.5C12.2 7.4 15.4 4 20 3.6 20 8 16.8 11.4 12 11.5Z" fill="var(--marker)" stroke="var(--accent-blue)" strokeWidth="1.25" strokeLinejoin="round" />
      <circle cx="12" cy="20.5" r="1.4" fill="var(--accent-blue)" />
    </svg>
  );
}
