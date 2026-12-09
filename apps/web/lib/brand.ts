/**
 * School branding for downloaded worksheets. Mirrors the renderer's pydantic models
 * (services/worker/branding/models.py), which validate again before printing.
 * Templates and slot labels live in brand-templates.json, read by both sides.
 */
import { z } from "zod";
import catalogue from "./brand-templates.json";

export const SLOTS = ["none", "logo", "institute", "logo_institute", "tagline", "institute_tagline",
  "logo_institute_tagline", "paper_title", "variant", "custom", "page", "date"] as const;
export const MASTHEADS = ["none", "logo_left", "logo_center", "logo_right", "text_only"] as const;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
export const LOGO_MAX_BYTES = 1.5 * 1024 * 1024;
const MAX_LOGO_CHARS = 2_000_000; // ~1.5 MB image as base64
const LOGO = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/;

const slot = z.enum(SLOTS);
export const bandSchema = z.object({
  left: slot.default("none"),
  center: slot.default("none"),
  right: slot.default("none"),
  custom_text: z.string().max(120).default(""),
  rule: z.boolean().default(true),
});
export const watermarkSchema = z.object({
  kind: z.enum(["none", "text", "logo"]).default("none"),
  text: z.string().max(60).default(""),
  placement: z.enum(["diagonal", "horizontal", "tiled"]).default("diagonal"),
  opacity: z.number().min(0.02).max(0.3).default(0.08),
  size: z.enum(["small", "medium", "large"]).default("medium"),
});
export const brandSchema = z.object({
  id: z.string().default(""),
  name: z.string().trim().min(1, "Give the branding a name.").max(80),
  institute: z.string().max(120).default(""),
  tagline: z.string().max(160).default(""),
  logo: z.string().max(MAX_LOGO_CHARS, "The logo is larger than 1.5 MB.").regex(LOGO, "The logo must be a PNG, JPEG, WebP or SVG image.").nullable().default(null),
  template: z.string().max(40).default("classic_center"),
  masthead: z.enum(MASTHEADS).default("logo_center"),
  header: bandSchema.default(bandSchema.parse({})),
  footer: bandSchema.default(bandSchema.parse({})),
  watermark: watermarkSchema.default(watermarkSchema.parse({})),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour like #1f2937.").transform((v) => v.toLowerCase()).default("#1f2937"),
  updated_at: z.string().default(""),
});

export type SlotContent = (typeof SLOTS)[number];
export type MastheadMode = (typeof MASTHEADS)[number];
export type Band = z.infer<typeof bandSchema>;
export type Watermark = z.infer<typeof watermarkSchema>;
export type Brand = z.infer<typeof brandSchema>;
export type BrandSummary = Omit<Brand, "logo"> & { has_logo: boolean };
export type BrandTemplate = { id: string; label: string; description: string; masthead: MastheadMode; header: Band; footer: Band; watermark: Partial<Watermark> };
export type BrandCatalogue = { templates: BrandTemplate[]; slots: { id: SlotContent; label: string }[]; mastheads: { id: MastheadMode; label: string }[] };

export const CATALOGUE = catalogue as BrandCatalogue;
export const DEFAULT_WATERMARK: Watermark = { kind: "none", text: "", placement: "diagonal", opacity: 0.08, size: "medium" };

/** Apply a layout template, keeping the school's details and any watermark text already typed. */
export function fromTemplate(t: BrandTemplate, base: Partial<Brand>): Brand {
  return {
    id: "", name: "", institute: "", tagline: "", logo: null, accent: "#1f2937", updated_at: "",
    ...base,
    template: t.id,
    masthead: t.masthead,
    header: { ...t.header },
    footer: { ...t.footer },
    watermark: { ...DEFAULT_WATERMARK, ...t.watermark, text: base.watermark?.text ?? "" },
  };
}

export const LOGO_SLOTS: SlotContent[] = ["logo", "logo_institute", "logo_institute_tagline"];
export const NAME_SLOTS: SlotContent[] = ["institute", "logo_institute", "institute_tagline", "logo_institute_tagline"];
export const TAG_SLOTS: SlotContent[] = ["tagline", "institute_tagline", "logo_institute_tagline"];

/** What a teacher can download for a lesson. */
export const VARIANTS = [
  { id: "worksheet", label: "Worksheet", hint: "Questions only, with a name line" },
  { id: "answer_key", label: "Answer key", hint: "Final answers, one line each" },
  { id: "solutions", label: "With solutions", hint: "Each question with its worked steps" },
] as const;
export type VariantId = (typeof VARIANTS)[number]["id"];
export const FORMATS = [{ id: "pdf", label: "PDF" }, { id: "docx", label: "Word" }] as const;
export type FormatId = (typeof FORMATS)[number]["id"];
