import { useId } from "react";
import { FIGURE_HEIGHT, FIGURE_WIDTH, type ExerciseFigure } from "@/lib/exerciseFigure";

// Keep the figure format compatible with saved lessons while rendering in the active theme.
const colors = { ink: "var(--text-primary)", blue: "var(--accent-blue)", teal: "var(--accent-teal)", orange: "var(--accent-yellow)" };

export function ExerciseDiagram({ figure }: { figure: ExerciseFigure }) {
  const id = useId();
  return (
    <figure className="mt-3 w-full max-w-[480px]">
      <svg role="img" aria-labelledby={id} viewBox={`0 0 ${FIGURE_WIDTH} ${FIGURE_HEIGHT}`}
        className="block h-auto w-full rounded-[8px] border border-subtle bg-surface">
        <title id={id}>{figure.description}</title>
        {figure.marks.map((mark, index) => {
          if (mark.kind === "label") {
            return <text key={index} x={mark.at[0]} y={mark.at[1]} textAnchor={mark.align ?? "start"}
              fontSize={17} fill={colors.ink} stroke="var(--bg-surface)" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
              {mark.text}
            </text>;
          }
          const stroke = colors[mark.color ?? "ink"];
          const fill = mark.fill ? `color-mix(in srgb, ${stroke} 13%, transparent)` : "none";
          if (mark.kind === "ellipse") {
            return <ellipse key={index} cx={mark.center[0]} cy={mark.center[1]} rx={mark.rx} ry={mark.ry}
              fill={fill} stroke={stroke} strokeWidth={2} />;
          }
          const points = mark.points.map((point) => point.join(",")).join(" ");
          const line = { points, stroke, strokeWidth: 2, strokeLinejoin: "round" as const, strokeDasharray: mark.dashed ? "6 4" : undefined };
          if (mark.closed) return <polygon key={index} {...line} fill={fill} />;
          const arrow = `${id}-arrow-${index}`;
          return (
            <g key={index}>
              {mark.arrow && (
                <marker id={arrow} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={5} markerHeight={5} orient="auto">
                  <path d="M0 0 L8 4 L0 8 Z" fill={stroke} />
                </marker>
              )}
              <polyline {...line} fill="none" markerEnd={mark.arrow ? `url(#${arrow})` : undefined} />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
