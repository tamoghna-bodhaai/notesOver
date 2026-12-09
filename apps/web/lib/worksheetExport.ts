import { VARIANTS, type VariantId } from "./brand";

export type WorksheetKind = "practice" | "examples" | "problems";

export function worksheetKind(value: unknown): WorksheetKind {
  return value === "examples" || value === "problems" ? value : "practice";
}

export function worksheetTitle(title: string, kind: WorksheetKind) {
  if (kind === "examples") return `${title} – Worked examples`;
  if (kind === "problems") return `${title} – Additional problems`;
  return title;
}

function safeName(value: string, limit: number) {
  return Array.from(value.replace(/[\\/:*?"<>|\u0000-\u001f\u007f\uD800-\uDFFF]+/gu, " ").replace(/\s+/g, " ").trim())
    .slice(0, limit).join("").replace(/[. ]+$/, "");
}

export function defaultWorksheetName(title: string, kind: WorksheetKind, variant: VariantId) {
  const base = safeName(worksheetTitle(title, kind), 90) || "Worksheet";
  if (kind === "examples") return base;
  const label = variant === "solutions" ? "Worksheet with solutions" : VARIANTS.find((v) => v.id === variant)!.label;
  return `${base} - ${label}`;
}

export function customWorksheetName(value: unknown) {
  return typeof value === "string" ? safeName(value.trim().replace(/\.(pdf|docx)$/i, ""), 120) : "";
}
