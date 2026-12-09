/** Saved school branding, per teacher. Same shapes as bitsatgen's /api/brands. */
import { and, desc, eq } from "drizzle-orm";
import { brandSchema, type Brand, type BrandSummary } from "../brand";
import { db, schema } from "./db";
import { LessonError } from "./lessons";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_BRANDS = 50;

/** Validate a brand from the editor. The first problem is reported in the editor's words. */
export function parseBrand(input: unknown): Brand {
  const parsed = brandSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join(".");
    throw new LessonError(issue?.message && !issue.message.startsWith("Invalid") ? issue.message : `Check the ${field || "branding"} field.`);
  }
  return parsed.data;
}

type Row = typeof schema.brands.$inferSelect;
const toBrand = (row: Row): Brand => ({ ...brandSchema.parse({ ...row.data, name: row.name }), id: row.id, updated_at: row.updatedAt.toISOString() });

export async function listBrands(userId: string): Promise<BrandSummary[]> {
  const rows = await db().select().from(schema.brands).where(eq(schema.brands.userId, userId)).orderBy(desc(schema.brands.updatedAt));
  return rows.map((row) => {
    const { logo, ...rest } = toBrand(row);
    return { ...rest, has_logo: Boolean(logo) };
  });
}

export async function getBrand(userId: string, id: string): Promise<Brand> {
  if (!UUID.test(id)) throw new LessonError("This branding doesn't exist.", 404);
  const [row] = await db().select().from(schema.brands).where(and(eq(schema.brands.id, id), eq(schema.brands.userId, userId))).limit(1);
  if (!row) throw new LessonError("This branding doesn't exist.", 404);
  return toBrand(row);
}

export async function createBrand(userId: string, input: unknown): Promise<Brand> {
  const brand = parseBrand(input);
  const count = (await db().select({ id: schema.brands.id }).from(schema.brands).where(eq(schema.brands.userId, userId))).length;
  if (count >= MAX_BRANDS) throw new LessonError(`You can keep up to ${MAX_BRANDS} brandings. Delete one you no longer use.`, 409);
  const { id: _id, updated_at: _u, ...data } = brand;
  const [row] = await db().insert(schema.brands).values({ userId, name: brand.name, data: { ...data, id: "", updated_at: "" } }).returning();
  return toBrand(row);
}

export async function updateBrand(userId: string, id: string, input: unknown): Promise<Brand> {
  await getBrand(userId, id);
  const brand = parseBrand(input);
  const { id: _id, updated_at: _u, ...data } = brand;
  const [row] = await db().update(schema.brands).set({ name: brand.name, data: { ...data, id: "", updated_at: "" }, updatedAt: new Date() })
    .where(and(eq(schema.brands.id, id), eq(schema.brands.userId, userId))).returning();
  return toBrand(row);
}

/** Lessons that used it fall back to no branding (lessons.brand_id is set null). Files already downloaded keep it. */
export async function deleteBrand(userId: string, id: string) {
  await getBrand(userId, id);
  await db().delete(schema.brands).where(and(eq(schema.brands.id, id), eq(schema.brands.userId, userId)));
  return { ok: true };
}
