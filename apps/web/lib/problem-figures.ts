import { z } from "zod";

export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
export const MAX_PROBLEM_FIGURES = 4;

const coordinate = z.number().int().min(0).max(1000);
export const problemFigureSchema = z.object({
  page: z.number().int().positive(),
  box: z.tuple([coordinate, coordinate, coordinate, coordinate]),
}).refine(({ box: [left, top, right, bottom] }) => left < right && top < bottom);

export type ProblemFigure = z.infer<typeof problemFigureSchema>;
export type FigureSourceKind = "image" | "pdf";

export function figureSourceKind(file: File): FigureSourceKind | undefined {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "pdf";
  if (/^image\/(png|jpeg|webp|gif)$/.test(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) return "image";
}
