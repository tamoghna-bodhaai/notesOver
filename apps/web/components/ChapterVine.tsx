/**
 * Chapter vine: a lesson's explainer videos drawn as leaves on a stem.
 * Each list item renders a <VineNode> (stem segment + leaf) inside its own <li>, which must be `relative`;
 * the <ol> gets `vineListClass` so there is room on the left for the stem.
 * A segment is green once its video is done, so the stem "grows" down the chapter as videos finish.
 */
export type VineStatus = "idle" | "running" | "paused" | "failed" | "done";

export const vineListClass = "relative pl-8";

const LEAF: Record<VineStatus, string> = {
  done: "bg-blue",
  running: "bg-[var(--marker)] ring-4 ring-[color-mix(in_srgb,var(--marker)_45%,transparent)] vine-bud",
  paused: "bg-[var(--marker)]",
  failed: "bg-canvas border-2 border-red",
  idle: "bg-canvas border-2 border-subtle",
};

export function VineNode({ status, last }: { status: VineStatus; last: boolean }) {
  return (
    <span aria-hidden className="pointer-events-none absolute -left-8 top-0 bottom-0 w-8">
      {/* Stem: from this leaf down to the next one (the list's 8px gap included). */}
      {!last && <span className={`absolute left-[11px] top-[26px] -bottom-[34px] w-[2px] rounded-full ${status === "done" ? "bg-blue" : "bg-subtle"}`} />}
      <span className={`absolute left-[4px] top-[21px] h-[10px] w-[16px] rounded-[10px_0_10px_0] ${LEAF[status]}`} />
    </span>
  );
}

/** "4 of 6 ready" next to the section heading. */
export function VineSummary({ done, total, running }: { done: number; total: number; running: number }) {
  if (!total) return null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-chip text-on-chip px-3 py-1 t-caption">
      <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--on-chip)_18%,transparent)]">
        <span className="absolute inset-y-0 left-0 rounded-full bg-blue transition-[width] duration-[320ms] ease-smooth" style={{ width: `${(done / total) * 100}%` }} />
      </span>
      {done === total ? "All ready" : `${done} of ${total} ready`}{running ? ` · ${running} generating` : ""}
    </span>
  );
}
