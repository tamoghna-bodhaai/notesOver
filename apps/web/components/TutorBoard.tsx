"use client";
import { memo, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ChevronLeft, ChevronRight, Presentation, X } from "lucide-react";
import { formula, rowsAt, type BoardStep, type Drawing } from "@/lib/tutorBoard";

const tick = (n: number) => {
  const text = Number(n.toPrecision(4)).toString();
  return text.length <= 7 ? text : n.toExponential(1);
};

function Graph({ graph }: { graph: Extract<Drawing, { kind: "show_graph" }> }) {
  const { points, threshold, xLabel, yLabel } = graph;
  const [index, select] = useState((graph.focus ?? points.length) - 1);
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  if (threshold !== undefined) ys.push(threshold);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = (hi - lo) * .1 || Math.abs(lo) * .1 || 1;
  const x = (v: number) => 86 + 496 * (v - xs[0]) / (xs[xs.length - 1] - xs[0]);
  const y = (v: number) => 16 + 182 * (hi + pad - v) / (hi - lo + 2 * pad);
  const target = points[index];
  const ticks = [0, .25, .5, .75, 1];
  return <figure className="tb-graph">
    <figcaption>{yLabel} <span>vs</span> {xLabel}{threshold !== undefined && <strong> · Reference {threshold}</strong>}</figcaption>
    <svg viewBox="0 0 640 244" role="img" aria-label={`${yLabel} plotted against ${xLabel}. Inspect samples below.`}
      onPointerMove={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        const pos = 640 * (e.clientX - rect.left) / rect.width;
        select(xs.reduce((best, v, i) => Math.abs(x(v)-pos) < Math.abs(x(xs[best])-pos) ? i : best, 0));
      }}>
      {ticks.map(t => {
        const a = xs[0] + t * (xs[xs.length - 1] - xs[0]);
        const b = lo === hi ? lo + (2*t-1)*pad : lo + t * (hi-lo);
        return <g key={t} fill="#d3dfdc" fontSize="17">
          <path d={`M86 ${y(b)}H582 M${x(a)} 16V198`} stroke="#ffffff22" />
          <text x="78" y={y(b)+6} textAnchor="end">{tick(b)}</text>
          <text x={x(a)} y="225" textAnchor="middle">{tick(a)}</text>
        </g>;
      })}
      <path d="M86 16V198H582" stroke="#bebebe" fill="none" />
      {lo < 0 && hi > 0 && <path d={`M86 ${y(0)}H582`} stroke="#bebebe" />}
      {xs[0] < 0 && xs[xs.length-1] > 0 && <path d={`M${x(0)} 16V198`} stroke="#bebebe" />}
      {threshold !== undefined && <path d={`M86 ${y(threshold)}H582`} stroke="#FFFF00" strokeWidth="2" strokeDasharray="8 6" />}
      <polyline points={points.map(p => `${x(p.x)},${y(p.y)}`).join(" ")} fill="none" stroke="#5CD0B3" strokeWidth="4" strokeLinejoin="round" />
      {points.length < 25 && points.map(p => <circle key={p.x} cx={x(p.x)} cy={y(p.y)} r="4" fill="#5CD0B3" />)}
      <circle cx={x(target.x)} cy={y(target.y)} r="8" fill="#FFFF00" stroke="#0f1117" strokeWidth="3" />
    </svg>
    <label>Inspect <input aria-label="Inspect graph point" type="range" min={0} max={points.length-1} value={index}
      aria-valuetext={`${xLabel} ${target.x}, ${yLabel} ${target.y}`} onChange={e => select(+e.target.value)} />
      <output>{xLabel} {target.x} · {yLabel} {target.y}</output>
    </label>
  </figure>;
}

function Flow({ flow }: { flow: Extract<Drawing, { kind: "show_flow" }> }) {
  const [focus, set] = useState(flow.focus ?? 1);
  const box = (text: string, n: number) => <button aria-pressed={focus === n} onClick={() => set(n)}>{text}</button>;
  return <div className="tb-flow" role="group" aria-label="Flowchart">
    {flow.steps.map((text,i) => <div key={i}>{i > 0 && <ArrowDown size={19} />}{box(text,i+1)}</div>)}
    {flow.yes && flow.no && <section>
      <div><span>Yes ↓</span>{box(flow.yes,flow.steps.length+1)}</div>
      <div><span>No ↓</span>{box(flow.no,flow.steps.length+2)}</div>
    </section>}
  </div>;
}

function Content({ drawing: d }: { drawing: Drawing }) {
  switch (d.kind) {
    case "show_math": return <div className="tb-math" dangerouslySetInnerHTML={{ __html: formula(d.latex, d.highlight) }} />;
    case "show_note": return <p>{d.note}</p>;
    case "show_flow": return <Flow flow={d} />;
    case "show_graph": return <Graph graph={d} />;
  }
}

type Props = { steps: BoardStep[]; startAt?: number; onClose?: () => void; onEnd?: () => void; onAsk?: (text: string) => boolean };
export const TutorBoard = memo(function TutorBoard({ steps, startAt, onClose, onEnd, onAsk }: Props) {
  const [review, setReview] = useState<number | undefined>(startAt);
  const [frame, showFrame] = useState(false);
  const count = review ?? steps.length;
  const { rows, active } = rowsAt(steps, count);
  const chosen = rows.find(r => r.step === active)?.drawing;
  const describe = chosen?.kind === "show_math" ? chosen.latex : chosen?.kind === "show_note" ? chosen.note
    : chosen?.kind === "show_graph" ? chosen.yLabel + " vs " + chosen.xLabel : chosen?.steps.join(" → ");
  const paper = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = paper.current, row = el?.querySelector<HTMLElement>("[aria-current=step]");
    if (el && row) {
      const top = row.offsetTop, bottom = top + row.offsetHeight;
      if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight)
        el.scrollTop = Math.min(top, Math.max(0, bottom - el.clientHeight + 10));
    }
  }, [count, frame]);
  return <section className={`tutor-board${frame ? " tb-frame" : ""}`} aria-label="Tutor blackboard">
    <header>
      <Presentation size={17} aria-hidden />
      <b>{frame ? "Paused" : onClose ? "Saved board" : "Blackboard"}</b>
      {onClose ? <button onClick={onClose} aria-label="Close board"><X size={18}/></button> : <>
        <button onClick={() => showFrame(!frame)}>{frame ? "Show board" : "View video"}</button>
        <button onClick={onEnd}>Resume</button>
      </>}
    </header>
    {!frame && <>
      <div className="tb-paper" ref={paper} tabIndex={0}>
        {rows.map(({step, drawing}) => <article key={step} aria-current={step === active ? "step" : undefined}>
          <small>{step}</small>
          <div key={step === active ? count : step}>
            <Content drawing={drawing} />
            {drawing.caption && <p className="tb-annotation">{drawing.caption}</p>}
          </div>
        </article>)}
      </div>
      <footer>
        <button aria-label="Previous step" disabled={count <= 1} onClick={() => setReview(count-1)}><ChevronLeft size={18}/></button>
        <span aria-live="polite">{count} / {steps.length}</span>
        <button aria-label="Next step" disabled={count >= steps.length} onClick={() => setReview(count+1 === steps.length ? undefined : count+1)}><ChevronRight size={18}/></button>
        {!onClose && review !== undefined && <button onClick={() => setReview(undefined)}>Go live</button>}
        {onAsk && <button onClick={() => { if (onAsk(`Explain board step ${active} (${describe}) again, focusing on why it works.`)) setReview(undefined); }}>Explain #{active}</button>}
      </footer>
    </>}
  </section>;
});
