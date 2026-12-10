import { ArrowDown } from "lucide-react";

export type GardenRing = {
  key: string;
  label: string;
  href: string;
  /** Finished: ready videos, published exercises. */
  done: number;
  /** Underway: generating videos, draft exercises. Drawn as a lighter arc after `done`. */
  partial: number;
  total: number;
  /** The headline value, e.g. "7 / 12 ready". */
  value: string;
  detail?: string;
  /** Share of this part that is ready (0–1) for the headline percent. Defaults to done / total. */
  progress?: number;
  /** Stroke colour of the ring. */
  color: string;
};

const SIZE = 132;
const STROKE = 9;
const GAP = 4;

/**
 * Signature lesson overview: one ring per kind of content (outer to inner),
 * a legend that jumps to each section, and one sentence on what is left
 * before the whole lesson is ready for class.
 */
export function LessonGarden({ rings, remaining }: { rings: GardenRing[]; remaining: string }) {
  // Each part of the lesson weighs the same, so a long list of one kind (e.g. 20 worked
  // examples) cannot drown out the others. Parts with nothing in them are left out.
  const counted = rings.filter((ring) => ring.total > 0);
  const shares = counted.map((ring) => Math.min(1, Math.max(0, ring.progress ?? ring.done / ring.total)));
  const complete = counted.length > 0 && counted.every((ring) => ring.done >= ring.total);
  const percent = complete ? 100 : counted.length
    ? Math.min(99, Math.floor((shares.reduce((a, b) => a + b, 0) / counted.length) * 100)) : 0;

  return (
    <div className="mt-3 flex flex-col gap-5 rounded-[20px] border border-subtle bg-surface p-5 elev-1 sm:flex-row sm:items-center">
      <div className="relative mx-auto shrink-0 sm:mx-0" style={{ width: SIZE, height: SIZE }}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} aria-hidden className="-rotate-90">
          {rings.map((ring, i) => {
            const r = SIZE / 2 - STROKE / 2 - i * (STROKE + GAP);
            const c = 2 * Math.PI * r;
            const share = (n: number) => (ring.total ? Math.min(n / ring.total, 1) : 0);
            const doneLength = share(ring.done) * c;
            const partialLength = share(ring.done + ring.partial) * c;
            const arc = { cx: SIZE / 2, cy: SIZE / 2, r, fill: "none", strokeWidth: STROKE, strokeLinecap: "round" as const };
            return (
              <g key={ring.key}>
                <circle {...arc} stroke="var(--bg-raised)" />
                {partialLength > doneLength && (
                  <circle {...arc} stroke={ring.color} strokeOpacity={0.35} strokeDasharray={`${partialLength} ${c}`}
                    className="transition-[stroke-dasharray] duration-700 ease-smooth" />
                )}
                {doneLength > 0 && (
                  <circle {...arc} stroke={ring.color} strokeDasharray={`${doneLength} ${c}`}
                    className="transition-[stroke-dasharray] duration-700 ease-smooth" />
                )}
              </g>
            );
          })}
        </svg>
        <span className="absolute inset-0 grid place-items-center text-center">
          <span>
            <span className="block t-h2 tabular-nums leading-none">{percent}%</span>
            <span className="mt-1 block t-caption text-fg3">{complete ? "grown" : "ready"}</span>
          </span>
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <ul className="flex flex-col">
          {rings.map((ring) => (
            <li key={ring.key}>
              <a href={ring.href} className="group -mx-2 flex items-center gap-3 rounded-[12px] px-2 py-1.5 hover:bg-raised">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: ring.color }} />
                <span className="min-w-0 flex-1">
                  <span className="t-small font-medium">{ring.label}</span>
                  {ring.detail && <span className="t-caption text-fg2"> · {ring.detail}</span>}
                </span>
                <span className="font-mono t-small tabular-nums shrink-0">{ring.value}</span>
                <ArrowDown size={14} className="shrink-0 text-fg3 group-hover:text-blue" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
        <p className={`rounded-[14px] px-3 py-2 t-small ${complete ? "bg-chip text-on-chip font-medium" : "bg-chip/70 text-on-chip"}`}>{remaining}</p>
      </div>
    </div>
  );
}
