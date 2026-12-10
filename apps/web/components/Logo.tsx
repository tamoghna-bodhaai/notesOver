import type { CSSProperties } from "react";

/**
 * The xplAIn "Spark" mark: an x that opens at its centre, with a four-point spark where the lines meet.
 * Strokes use currentColor; the spark uses `--spark` (falls back to currentColor), so a parent can tint it.
 * Small sizes get heavier strokes and a bigger spark so the mark survives at favicon/sidebar scale.
 */
const SPARKS = {
  8: "M32 18C33.6 28 36 30.4 46 32C36 33.6 33.6 36 32 46C30.4 36 28 33.6 18 32C28 30.4 30.4 28 32 18Z",
  9: "M32 16C33.8 28 36 30.2 48 32C36 33.8 33.8 36 32 48C30.2 36 28 33.8 16 32C28 30.2 30.2 28 32 16Z",
  10: "M32 14C34 28 36 30 50 32C36 34 34 36 32 50C30 36 28 34 14 32C28 30 30 28 32 14Z",
} as const;

export function SparkMark({ size = 16, className, label }: { size?: number; className?: string; label?: string }) {
  const weight = size <= 16 ? 10 : size <= 28 ? 9 : 8;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <g stroke="currentColor" strokeWidth={weight} strokeLinecap="round" fill="none">
        <path d="M14 14L24 24" /><path d="M40 40L50 50" /><path d="M50 14L40 24" /><path d="M24 40L14 50" />
      </g>
      <path d={SPARKS[weight]} style={{ fill: "var(--spark, currentColor)" } as CSSProperties} />
    </svg>
  );
}

/** Cobalt app-icon tile holding the mark (white x + marker-yellow spark; inverts in dark mode). */
export function BrandTile({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`brand-tile ${className}`} style={{ width: size, height: size, borderRadius: Math.round(size * 0.25) }}>
      <SparkMark size={Math.round(size * 0.68)} />
    </span>
  );
}

/** "xplAIn" with the AI lit in the primary accent. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`brand-word ${className}`}>xpl<span className="brand-ai">AI</span>n</span>;
}
