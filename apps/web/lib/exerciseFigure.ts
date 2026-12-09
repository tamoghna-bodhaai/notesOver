import { z } from "zod";

export const FIGURE_WIDTH = 480;
export const FIGURE_HEIGHT = 300;

const x = z.number().min(0).max(FIGURE_WIDTH);
const y = z.number().min(0).max(FIGURE_HEIGHT);
const point = z.tuple([x, y]);
const color = z.enum(["ink", "blue", "teal", "orange"]);
const mark = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("line"), points: z.array(point).min(2).max(40),
    closed: z.boolean().optional(), dashed: z.boolean().optional(),
    arrow: z.boolean().optional(), fill: z.boolean().optional(), color: color.optional(),
  }),
  z.object({
    kind: z.literal("ellipse"), center: point, rx: z.number().min(1).max(FIGURE_WIDTH / 2),
    ry: z.number().min(1).max(FIGURE_HEIGHT / 2), fill: z.boolean().optional(), color: color.optional(),
  }),
  z.object({
    kind: z.literal("label"), at: point, text: z.string().trim().min(1).max(60),
    align: z.enum(["start", "middle", "end"]).optional(),
  }),
]);

export const exerciseFigureSchema = z.object({
  description: z.string().trim().min(1).max(1000),
  marks: z.array(mark).min(1).max(60).refine((marks) => marks.some((mark) => mark.kind !== "label")),
});

export type ExerciseFigure = z.infer<typeof exerciseFigureSchema>;
