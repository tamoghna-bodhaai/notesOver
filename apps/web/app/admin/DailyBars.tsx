"use client";
import { useState } from "react";
import { usd } from "./format";

/**
 * One series, one hue: daily bars for the last 30 days. The title names the series (no legend needed),
 * bars have a 2px gap and 4px rounded tops on the baseline, hover/focus shows the exact value, and a table view follows.
 */
export function DailyBars({ title, data, unit = "count" }: { title: string; data: { day: string; value: number }[]; unit?: "count" | "usd" }) {
  const format = unit === "usd" ? usd : (n: number) => n.toLocaleString("en-IN");
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = 120, top = 8, bottom = 18;
  const max = Math.max(...data.map((d) => d.value), 0);
  const scaleMax = max > 0 ? niceCeil(max) : 1;
  const step = W / data.length;
  const barW = Math.max(step - 2, 1);
  const y = (v: number) => H - bottom - ((H - top - bottom) * v) / scaleMax;
  const total = data.reduce((s, d) => s + d.value, 0);
  const label = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const h = hover != null ? data[hover] : null;
  return (
    <figure className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="t-small font-medium">{title}</span>
        <span className="t-caption text-fg2 tabular-nums" aria-live="polite">{h ? `${label(h.day)}: ${format(h.value)}` : `30 days: ${format(total)}`}</span>
      </figcaption>
      <div className="mt-2 flex gap-2">
        <div className="flex flex-col justify-between t-caption text-fg3 tabular-nums text-right py-0 h-[96px] shrink-0" aria-hidden><span>{format(scaleMax)}</span><span>0</span></div>
        <svg viewBox={`0 0 ${W} ${H - bottom}`} preserveAspectRatio="none" className="flex-1 min-w-0 w-0 h-[96px] overflow-visible" role="img" aria-label={`${title}, last 30 days, total ${format(total)}`} onMouseLeave={() => setHover(null)}>
          <line x1={0} x2={W} y1={y(scaleMax)} y2={y(scaleMax)} stroke="var(--border-subtle)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--border-subtle)" vectorEffect="non-scaling-stroke" />
          {data.map((d, i) => {
            const x = i * step + 1;
            const yy = y(d.value);
            const hgt = H - bottom - yy;
            return (
              <g key={d.day}>
                {hgt > 0 && <path d={roundedTop(x, yy, barW, hgt, Math.min(3, barW / 2, hgt))} fill="var(--accent-blue)" opacity={hover == null || hover === i ? 1 : 0.45} />}
                {/* Hit target: the full column, bigger than the bar. */}
                <rect x={i * step} y={0} width={step} height={H - bottom} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex justify-between t-caption text-fg3 mt-1 pl-8" aria-hidden><span>{label(data[0]?.day ?? "")}</span><span>{label(data[data.length - 1]?.day ?? "")}</span></div>
      <details className="mt-1">
        <summary className="t-caption text-fg3 cursor-pointer hover:text-fg2">Table view</summary>
        <table className="mt-2 w-full t-caption tabular-nums">
          <thead><tr className="text-fg3 text-left"><th className="font-medium py-1">Day</th><th className="font-medium py-1 text-right">{title}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.day} className="border-t border-subtle"><td className="py-1 text-fg2">{label(d.day)}</td><td className="py-1 text-right">{format(d.value)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

function niceCeil(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}
