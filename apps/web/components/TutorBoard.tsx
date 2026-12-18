"use client";
import { memo, useCallback, useEffect, useMemo, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Presentation, X } from "lucide-react";
import { BoardAudio, type Recording } from "./BoardAudio";
import { parseStroke } from "@/lib/tutorSketch";
import { formula, rowsAt, type BoardRow, type BoardStep, type Drawing } from "@/lib/tutorBoard";

const tick = (n: number) => {
  const text = Number(n.toPrecision(4)).toString();
  return text.length <= 7 ? text : n.toExponential(1);
};

function Ring() {
  return <svg aria-hidden className="tb-ring" viewBox="0 0 150 56" preserveAspectRatio="none">
    <path pathLength="1" d="M117 6 C80 -3 0 3 4 31 S149 62 146 25 C145 7 95 -1 57 5 M12 39 Q4 35 7 22" />
  </svg>;
}

function Arrow() {
  return <svg aria-hidden className="tb-arrow" viewBox="0 0 56 30">
    <path pathLength="1" d="M2 25 Q21 8 52 8 M40 2 L53 8 L42 17" />
  </svg>;
}

// Emphasize only values already present in the tutor's words.
function ChalkLine({ text, result = false }: { text: string; result?: boolean }) {
  const parts = text.split(/([−-]?[₹$€£]?\d+(?:[.,]\d+)*%?)/g);
  return <span>{parts.map((part, i) => {
    if (i % 2 === 0) return part;
    if (result && i === parts.length - 2)
      return <span key={i} className="tb-result">{part}<Ring /></span>;
    if (result && i > 1) return part;
    return <span key={i} className="tb-value">{part}</span>;
  })}</span>;
}

// Mounted by the PCM cue. Only interpolate inside this short teaching beat.
// Unmounting (another cue, review or closing the board) cancels outstanding frames.
function useProgress(enabled: boolean, elapsed?:number) {
  const [progress, set] = useState(1);
  useLayoutEffect(() => {
    if (!enabled || elapsed!==undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let frame = 0;
    function draw() {
      const t = Math.min(1,(performance.now()-start)/780);
      set(t);
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [enabled,elapsed!==undefined]);
  if (enabled && elapsed!==undefined && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    return Math.min(1,elapsed/780);
  return progress;
}

type Transition = Pick<BoardRow, "previous" | "compare" | "motion"> & { animate: boolean; elapsed?:number };

function Sketch({ lines, description, focus, previous, compare, animate, elapsed, motion }: Transition & {
  lines: string[]; description: string; focus?: number;
}) {
  const before = previous && "sketch" in previous ? previous.sketch : undefined;
  const p = useProgress(animate && !!before,elapsed);
  const t = motion === "accelerate" ? p*p : motion === "decelerate" ? p*(2-p) : p;
  const old = before?.map(parseStroke);
  const strokes = lines.map((line,i) => {
    const next = parseStroke(line), prior = old?.[i];
    if (!next || !prior || prior.kind !== next.kind || next.coords.length !== prior.coords.length || t === 1) return next;
    return {...next, coords: next.coords.map((v,j) => prior.coords[j]+(v-prior.coords[j])*t)};
  });
  const labels = strokes.flatMap(s => s?.label ? [s.label] : []);
  function shape(s: ReturnType<typeof parseStroke>, i: number, ghost = false) {
      if (!s || s.label) return null;
      const [x,y,a,b,c,d] = s.coords;
      const pen = { stroke: !ghost && focus === i+1 ? "var(--yellow)" : s.color, pathLength: 1 };
      switch (s.kind) {
        case "circle": return <circle key={i} {...pen} cx={x} cy={y} r={a}/>;
        case "ellipse": return <ellipse key={i} {...pen} cx={x} cy={y} rx={a} ry={b}/>;
        case "box": return <rect key={i} {...pen} x={x} y={y} width={a} height={b} rx={2}/>;
        case "dash": return <path key={i} stroke={pen.stroke} strokeDasharray="3 3" d={`M${x} ${y} L${a} ${b}`}/>;
        case "line": return <polyline key={i} {...pen} points={s.coords.join(" ")}/>;
        case "curve": return <path key={i} {...pen} d={`M${x} ${y} Q${a} ${b} ${c} ${d}`}/>;
        case "arrow": {
          const angle = Math.atan2(b-y,a-x)*180/Math.PI;
          const size = Math.min(7, Math.hypot(b-y,a-x)*.4);
          return <g key={i}>
            <path {...pen} d={`M${x} ${y} L${a} ${b}`}/>
            <path stroke={pen.stroke} transform={`translate(${a} ${b}) rotate(${angle})`} d={`M-${size} -${size/2} L0 0 L-${size} ${size/2}`}/>
          </g>;
        }
      }
  }
  return <svg className="tb-sketch" viewBox="-5 -5 170 148" role="img"
    aria-label={[description, ...labels].join(" · ")}>
    {compare && <g opacity=".27" className="tb-ghost">{old?.map((s,i) =>
      before?.[i] !== lines[i] && shape(s,i,true))}</g>}
    {strokes.map((s,i) => <g key={i} className={before?.[i] && old?.[i]?.kind === s?.kind ? "" : "tb-new"}
      style={{animationDelay: (before ? 0 : i*40)+"ms"}} strokeWidth={focus === i+1 ? 3 : undefined}>
      {shape(s,i)}
    </g>)}
    {strokes.map((s,i) => {
      if (!s?.label) return null;
      const [x,y] = s.coords;
      const halfWidth = Math.min(78, s.label.length*4);
      // Move oversized center labels outside small circles with a leader.
      const circle = strokes.find(t => t?.kind === "circle" && t.coords[0] === x && t.coords[1] === y && t.coords[2] < halfWidth);
      const side = x > 80 ? -1 : 1;
      const outside = circle && (side > 0 ? 160-x : x) >= circle.coords[2]+8+2*halfWidth;
      const edge = circle ? x+side*circle.coords[2] : x;
      const anchor = outside ? edge+side*(8+halfWidth) : x;
      return <g key={i} className={before?.[i] ? "" : "tb-new"} style={{animationDelay: (before ? 0 : i*40)+"ms"}}>
        {outside && <path d={`M${edge} ${y}h${side*9}`} stroke={s.color} strokeWidth="1"/>}
        <text x={Math.max(halfWidth,Math.min(160-halfWidth,anchor))} y={Math.max(7,Math.min(113,y))}
        fill={focus === i+1 ? "var(--yellow)" : s.color} textAnchor="middle" dominantBaseline="central" fontSize="14"
        stroke="#202020" strokeWidth="3" paintOrder="stroke">{s.label}</text>
      </g>;
    })}
    <text x="80" y="138" textAnchor="middle" fontSize="11" stroke="none" fill="#ccc">Sketch · not to scale</text>
  </svg>;
}

function Graph({ graph, previous, compare, animate, elapsed }: Transition & { graph: Extract<Drawing, { kind: "show_graph" }> }) {
  const { threshold, xLabel, yLabel } = graph;
  const old = previous?.kind === "show_graph" ? previous.points : undefined;
  const t = useProgress(animate && !!old && graph.points !== old,elapsed);
  const points = graph.points.map(({x,y},i) => ({x,y:old && t < 1 ? old[i].y+(y-old[i].y)*t : y}));
  const [index, select] = useState((graph.focus ?? points.length) - 1);
  const xs = points.map(p => p.x), ys = graph.points.map(p => p.y);
  if (old) ys.push(...old.map(p => p.y));
  if (threshold !== undefined) ys.push(threshold);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = (hi - lo) * .1 || Math.abs(lo) * .1 || 1;
  const x = (v: number) => 86 + 496 * (v - xs[0]) / (xs[xs.length - 1] - xs[0]);
  const y = (v: number) => 16 + 182 * (hi + pad - v) / (hi - lo + 2 * pad);
  const target = graph.points[index];
  const marker = points[index];
  const ticks = [0, .5, 1];
  const gradient = useId();
  const level = threshold === undefined ? undefined : y(threshold);
  const trace = points.map(p => `${x(p.x)},${y(p.y)}`).join(" ");
  return <figure className="tb-graph">
    <figcaption>{yLabel} <span>vs</span> {xLabel}{threshold !== undefined && <strong> · Reference {threshold}</strong>}</figcaption>
    <svg viewBox="0 0 640 244" role="img" aria-label={`${yLabel} plotted against ${xLabel}. Inspect samples below.`}
      onPointerMove={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        const pos = 640 * (e.clientX - rect.left) / rect.width;
        select(xs.reduce((best, v, i) => Math.abs(x(v)-pos) < Math.abs(x(xs[best])-pos) ? i : best, 0));
      }}>
      {level !== undefined && <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="198">
          <stop offset={level/198} stopColor="var(--mint)" />
          <stop offset={level/198} stopColor="var(--coral)" />
        </linearGradient>
      </defs>}
      {ticks.map(t => {
        const a = xs[0] + t * (xs[xs.length - 1] - xs[0]);
        const b = lo === hi ? lo + (2*t-1)*pad : lo + t * (hi-lo);
        return <g key={t} fill="currentColor" fontSize="22">
          <path d={`M81 ${y(b)}h10 M${x(a)} 194v9`} stroke="currentColor" strokeWidth="2" />
          <text x="74" y={y(b)+6} textAnchor="end">{tick(b)}</text>
          <text x={x(a)} y="227" textAnchor="middle">{tick(a)}</text>
        </g>;
      })}
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M78 22L86 8L94 23 M86 9Q84 99 86 198Q368 200 612 198L599 191 M612 198L599 205" />
        {lo < 0 && hi > 0 && <path d={`M86 ${y(0)}H582`} opacity=".55" />}
        {xs[0] < 0 && xs[xs.length-1] > 0 && <path d={`M${x(0)} 16V198`} opacity=".55" />}
        {level !== undefined && <path d={`M86 ${level}H605`} stroke="var(--yellow)" strokeWidth="2.6" strokeDasharray="14 9 10 8" />}
        {compare && old && <polyline className="tb-ghost" points={old.map(p => `${x(p.x)},${y(p.y)}`).join(" ")} opacity=".45" strokeDasharray="6 6" />}
        <polyline className={old ? undefined : "tb-trace"} pathLength="1" points={trace} stroke={level === undefined ? "var(--mint)" : `url(#${gradient})`} strokeWidth="4" strokeLinejoin="round" />
        <path d={`M86 ${y(marker.y)}H${x(marker.x)}V198`} strokeDasharray="3 7" opacity=".4" />
      </g>
      {points.length < 25 && points.map(p => <circle key={p.x} cx={x(p.x)} cy={y(p.y)} r="4" fill={threshold !== undefined && p.y < threshold ? "var(--coral)" : "var(--mint)"} />)}
      <g transform={`translate(${x(marker.x)},${y(marker.y)})`}>
        <circle r="5" fill="var(--yellow)" />
        <path d="M4 -11 C-13 -14 -18 11 -1 12 S15 -12 -2 -11" stroke="var(--yellow)" strokeWidth="2" fill="none" />
      </g>
    </svg>
    <label>Inspect <input aria-label="Inspect graph point" type="range" min={0} max={points.length-1} value={index}
      aria-valuetext={`${xLabel} ${target.x}, ${yLabel} ${target.y}`} onChange={e => select(+e.target.value)} />
      <output>{xLabel} {target.x} · {yLabel} {target.y}</output>
    </label>
  </figure>;
}

function Flow({ flow }: { flow: Extract<Drawing, { kind: "show_flow" }> }) {
  const [focus, set] = useState(flow.focus ?? 1);
  const box = (text: string, n: number) => <button aria-pressed={focus === n} onClick={() => set(n)}>{text}{focus === n && <Ring />}</button>;
  return <div className="tb-flow" role="group" aria-label="Flowchart">
    {flow.steps.map((text,i) => <div key={i}>{i > 0 && <Arrow />}{box(text,i+1)}</div>)}
    {flow.yes && flow.no && <section>
      <div><Arrow /><span>Yes</span>{box(flow.yes,flow.steps.length+1)}</div>
      <div><Arrow /><span>No</span>{box(flow.no,flow.steps.length+2)}</div>
    </section>}
  </div>;
}

function Content({ drawing: d, ...motion }: Transition & { drawing: Drawing }) {
  switch (d.kind) {
    case "show_math": return <div className="tb-math" dangerouslySetInnerHTML={{ __html: formula(d.latex, d.highlight) }} />;
    case "show_example": return <div className="tb-example">
      <p><ChalkLine text={d.setup} /></p>
      <ol>{d.outcomes.map((outcome,i) => <li key={i}><Arrow /><ChalkLine text={outcome} result={outcome.includes("=") || i === d.outcomes.length - 1} /></li>)}</ol>
    </div>;
    case "show_note": return <p><ChalkLine text={d.note} /></p>;
    case "show_flow": return <Flow flow={d} />;
    case "show_graph": return <Graph graph={d} {...motion} />;
  }
}

// Use the actual final drawing in a small, inert viewport. No tutor session.
export function BoardPreview({steps}: {steps:BoardStep[]}) {
  const {rows,active}=rowsAt(steps);
  const d=rows.find(r=>r.step===active)?.drawing;
  if (!d) return null;
  return <div className="tb-thumb" inert aria-hidden>
    <div className="tutor-board"><div className="tb-paper">
      {"sketch" in d && d.sketch ? <Sketch lines={d.sketch} focus={d.focus} description="" animate={false}/> :
        <Content drawing={d} animate={false}/>}
    </div></div>
  </div>;
}

type Props = { recording?:Recording; replay?:boolean; steps: BoardStep[]; startAt?: number; onClose?: () => void; onEnd?: () => void; onAsk?: (text: string) => boolean };
export const TutorBoard = memo(function TutorBoard({ steps, startAt, replay, recording, onClose, onEnd, onAsk }: Props) {
  const [review, setReview] = useState<number | undefined>(startAt);
  const [failed,fail] = useState(false);
  const sound=failed ? undefined : recording;
  const [time,setTime]=useState(sound?.cues[0] ?? 0);
  // After the chalk has settled, only update the playback controls until
  // the next cue. Avoid rendering every formula on each audio frame.
  const sync = useCallback((seconds:number)=>{
    if (!sound) return;
    const i = Math.max(0,sound.cues.findLastIndex(c=>c<=seconds));
    setTime(Math.min(seconds,sound.cues[i]+1.5));
  },[sound]);
  const [running,run] = useState(!!replay);
  const [cycle,restart] = useState(0);
  useEffect(()=>{
    if (sound || !running || !review || review>=steps.length) return;
    const timer=setTimeout(()=>setReview(review+1),1900);
    return ()=>clearTimeout(timer);
  },[running,review,steps.length,sound]);
  const [frame, showFrame] = useState(false);
  const count = sound ? Math.max(1,sound.cues.findLastIndex(c=>c<=time)+1) : Math.min(review ?? steps.length, steps.length);
  const elapsed=sound ? Math.max(0,(time-sound.cues[count-1])*1000) : undefined;
  const { rows, active } = useMemo(()=>rowsAt(steps,count),[steps,count]);
  const chosen = rows.find(r => r.step === active)?.drawing;
  const describe = chosen?.kind === "show_math" ? chosen.latex : chosen?.kind === "show_note" ? chosen.note
    : chosen?.kind === "show_example" ? [chosen.setup, ...chosen.outcomes].join(" · ")
    : chosen?.kind === "show_graph" ? chosen.yLabel + " vs " + chosen.xLabel : chosen?.steps.join(" → ");
  const paper = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if (elapsed===undefined) return;
    for (const animation of paper.current?.getAnimations({subtree:true}) ?? []) {
      animation.pause();
      animation.currentTime=elapsed;
    }
  },[count,elapsed]);
  useLayoutEffect(() => {
    const el = paper.current, row = el?.querySelector<HTMLElement>("[aria-current=step]");
    if (el && row) {
      const top = row.offsetTop, bottom = top + row.offsetHeight;
      if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight)
        el.scrollTop = Math.min(top, Math.max(0, bottom - el.clientHeight + 10));
    }
  }, [count, frame, steps]);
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
      <div className="tb-paper" key={cycle} ref={paper} tabIndex={0}>
        {rows.map(({step, drawing, previous, compare, changedAt, motion: timing}) => {
          const motion = {previous, compare, elapsed, motion: timing, animate: changedAt === count && step === active};
          return <article key={step} aria-current={step === active ? "step" : undefined}>
          {rows.length > 1 && <small>{step}</small>}
          <div key={step === active ? count : step} className={drawing.kind}>
            {"sketch" in drawing && drawing.sketch && <Sketch {...motion} focus={drawing.focus} lines={drawing.sketch} description={drawing.caption ?? (drawing.kind === "show_example" ? drawing.setup : drawing.kind === "show_note" ? drawing.note : drawing.latex)} />}
            <Content drawing={drawing} {...motion} />
            {drawing.caption && <p className="tb-annotation"><Arrow />{drawing.caption}</p>}
          </div>
        </article>})}
      </div>
      <footer>
        {sound ? <BoardAudio recording={sound} onTime={sync} onFailure={()=>fail(true)}/> : <>
        {failed && <span role="status">Audio unavailable</span>}
        <button aria-label="Previous step" disabled={count <= 1} onClick={() => {run(false);setReview(count-1);}}><ChevronLeft size={18}/></button>
        <span aria-live="polite">{count} / {steps.length}</span>
        <button aria-label="Next step" disabled={count >= steps.length} onClick={() => {run(false);setReview(!onClose && count+1 === steps.length ? undefined : count+1);}}><ChevronRight size={18}/></button>
        {replay && (count===steps.length ?
          <button onClick={()=>{restart(c=>c+1);setReview(1);run(true);}}>Replay</button> :
          <button onClick={()=>run(!running)}>{running?"Pause":"Play"}</button>)}
        {!onClose && review !== undefined && <button onClick={() => setReview(undefined)}>Go live</button>}
        {onAsk && <button onClick={() => { if (onAsk(`Explain board step ${active} (${describe}) again, focusing on why it works.`)) setReview(undefined); }}>Explain #{active}</button>}
        </>}
      </footer>
    </>}
  </section>;
});
