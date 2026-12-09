/**
 * Branded worksheet files. A lesson's exercises, problems, or worked examples become a Worksheet (services/worker/branding/models.py),
 * rendered as PDF or Word by the worker. Answers and steps come from each question's saved solution: no model calls.
 * Files are content-addressed: identical content, export settings and custom names reuse the same file.
 */
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { lessonOutline, topicName, topicParentName } from "../lessonOrder";
import { VARIANTS, type Brand, type FormatId, type VariantId } from "../brand";
import type { ExerciseFigure } from "../exerciseFigure";
import { customWorksheetName, defaultWorksheetName, worksheetKind, worksheetTitle, type WorksheetKind } from "../worksheetExport";
import { getBrand, parseBrand } from "./brands";
import { db, schema } from "./db";
import { getJob } from "./jobs";
import { BOARD_LABEL, findChapter, LessonError, lessonItemRows, ownLesson, SUBJECT_LABEL } from "./lessons";
import { enqueueExport } from "./queue";
import * as storage from "./storage";
import type { Script } from "./script";

/** Bump when the renderer's output changes, so cached files are made again. */
const RENDERER_VERSION = 3;
const MAX_QUESTIONS = 200;
/** A queued or rendering file older than this is treated as lost (worker restarted) and made again. */
const STALE_MS = 3 * 60_000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Question = { n: number; text: string; figure: ExerciseFigure | null; answer: string | null; steps: string[] };
type Worksheet = { title: string; subtitle: string; sections: { heading: string; questions: Question[] }[]; student_line: boolean; answer_space: boolean; brand: Brand | null };
export type ExportOptions = { studentLine: boolean; answerSpace: boolean };
type Item = typeof schema.lessonItems.$inferSelect;

const solutionSteps = (text: string | null) => text?.split(/\n+/).map((step) => step.trim()).filter(Boolean) ?? [];

/** Prefer the verified video solution when available, then use the saved written work. */
async function solutionOf(it: Item): Promise<{ answer: string | null; steps: string[] }> {
  const steps = solutionSteps(it.solution);
  const job = it.videoId && it.videoUserId ? await getJob(it.videoUserId, it.videoId) : null;
  const sol = (job?.script as Script | null)?.solution;
  if (sol?.finalAnswer) return { answer: sol.finalAnswer, steps: sol.steps?.length ? sol.steps : steps };
  return { answer: it.answer, steps };
}

type WorksheetGroup = { id: string; heading: string; kind: "exercise" | "problems" | "examples"; published: boolean; items: Item[] };

function worksheetGroups(rows: Item[], kind: WorksheetKind): WorksheetGroup[] {
  const outline = lessonOutline(rows.map((it) => ({ ...it, exercisePosition: it.exerciseFor ? it.pos : null })));
  const groups: WorksheetGroup[] = [];
  const problems: Item[] = [];
  for (const { item, examples, questions } of outline) {
    if (kind === "examples") {
      if (!examples.length) continue;
      const parent = item.kind === "topic" ? topicParentName(item.text) : undefined;
      const heading = [topicName(item.text), parent].filter(Boolean).join(" · ");
      groups.push({ id: item.id, heading, kind: "examples", published: true, items: examples });
    } else if (item.kind === "problem") {
      problems.push(item);
    } else if (kind === "practice" && questions.length) {
      groups.push({ id: item.id, heading: topicName(item.text), kind: "exercise", published: !!item.exercisePublishedAt, items: questions });
    }
  }
  if (problems.length) groups.push({ id: "problems", heading: kind === "problems" ? "Additional problems" : "Worksheet problems", kind: "problems", published: true, items: problems });
  return groups;
}

export async function worksheetSource(userId: string, lessonId: string, kind: WorksheetKind = "practice") {
  const lesson = await ownLesson(userId, lessonId);
  const groups = await Promise.all(worksheetGroups(await lessonItemRows(lessonId), kind).map(async ({ items, ...group }) => ({
    ...group,
    questions: await Promise.all(items.map(async (item) => {
      const { answer, steps } = await solutionOf(item);
      return {
        id: item.id, text: item.text, hasAnswer: Boolean(answer), hasSteps: steps.length > 0,
        solved: Boolean(answer && (kind === "practice" || steps.length)),
      };
    })),
  })));
  return { title: lesson.title, brandId: lesson.brandId, groups };
}

function parseOptions(b: Record<string, unknown>) {
  const variant = VARIANTS.some((v) => v.id === b.variant) ? b.variant as VariantId : null;
  const format = b.format === "pdf" || b.format === "docx" ? b.format as FormatId : null;
  if (!variant) throw new LessonError("Choose Worksheet, Answer key or With solutions.");
  if (!format) throw new LessonError("Choose PDF or Word.");
  const o = (b.options ?? {}) as Record<string, unknown>;
  return { variant, format, options: { studentLine: o.studentLine !== false, answerSpace: o.answerSpace === true } };
}

/** Build the lesson's worksheet from the picked items, in lesson order, numbered 1…n. */
async function buildWorksheet(lesson: Awaited<ReturnType<typeof ownLesson>>, itemIds: string[], options: ExportOptions, brand: Brand | null, kind: WorksheetKind): Promise<Worksheet> {
  const rows = await lessonItemRows(lesson.id);
  const picked = new Set(itemIds);
  const plan = worksheetGroups(rows, kind)
    .map(({ heading, items }) => ({ heading, items: items.filter((item) => picked.has(item.id)) }))
    .filter(({ items }) => items.length > 0);
  if (!plan.length) throw new LessonError("Tick at least one question to put on the worksheet.");
  let n = 0;
  const sections = await Promise.all(plan.map(async (s) => ({
    heading: s.heading,
    questions: await Promise.all(s.items.map(async (it) => ({ n: 0, text: it.text, figure: it.exerciseFigure ?? null, ...(await solutionOf(it)) }))),
  })));
  for (const s of sections) for (const q of s.questions) q.n = ++n;
  if (n > MAX_QUESTIONS) throw new LessonError(`A worksheet can hold up to ${MAX_QUESTIONS} questions.`);
  const found = findChapter(lesson.board, lesson.grade, lesson.subject, lesson.chapterId);
  const subtitle = [`${BOARD_LABEL[lesson.board] ?? lesson.board} Class ${lesson.grade}`, SUBJECT_LABEL[lesson.subject] ?? lesson.subject,
    found?.chapter.name && found.chapter.name.toLowerCase() !== lesson.title.trim().toLowerCase() ? found.chapter.name : null]
    .filter(Boolean).join(" · ");
  return { title: worksheetTitle(lesson.title, kind), subtitle, sections, student_line: options.studentLine, answer_space: options.answerSpace, brand };
}

/** Find or create the file for this request; enqueue it unless it's already made or on its way. */
async function ensureExport(userId: string, lessonId: string | null, request: Record<string, unknown>, variant: VariantId, format: FormatId, filename: string, customName?: string) {
  const hash = createHash("sha256").update(JSON.stringify({ v: RENDERER_VERSION, request, customName })).digest("hex");
  const t = schema.worksheetExports;
  const [existing] = await db().select().from(t).where(and(eq(t.userId, userId), eq(t.hash, hash))).limit(1);
  if (existing) {
    const stale = (existing.status === "queued" || existing.status === "rendering") && Date.now() - existing.updatedAt.getTime() > STALE_MS;
    const lost = existing.status === "done" && (!existing.key || !(await storage.exists(existing.key)));
    if (existing.status === "failed" || stale || lost) {
      await db().update(t).set({ status: "queued", error: null, key: null, request, filename, updatedAt: new Date() }).where(eq(t.id, existing.id));
      await enqueueExport({ exportId: existing.id, userId });
      return { id: existing.id, status: "queued" as const };
    }
    if (existing.filename !== filename) await db().update(t).set({ filename }).where(eq(t.id, existing.id));
    return { id: existing.id, status: existing.status };
  }
  const [row] = await db().insert(t).values({ userId, lessonId, hash, variant, format, filename, request }).onConflictDoNothing().returning({ id: t.id });
  if (!row) return ensureExport(userId, lessonId, request, variant, format, filename); // a parallel request made it first
  await enqueueExport({ exportId: row.id, userId });
  return { id: row.id, status: "queued" as const };
}

/** POST /api/lessons/:id/exports */
export async function createLessonExport(userId: string, lessonId: string, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>;
  const kind = worksheetKind(b.kind);
  const { variant, format, options } = parseOptions(kind === "examples" ? { ...b, variant: "solutions", options: { studentLine: false, answerSpace: false } } : b);
  const itemIds = Array.isArray(b.itemIds) ? b.itemIds.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, MAX_QUESTIONS * 2) : [];
  const brandId = typeof b.brandId === "string" && b.brandId ? b.brandId : null;
  const brand = brandId ? await getBrand(userId, brandId) : null;
  const lesson = await ownLesson(userId, lessonId);
  const worksheet = await buildWorksheet(lesson, itemIds, options, brand, kind);
  await db().update(schema.lessons).set({ brandId }).where(and(eq(schema.lessons.id, lessonId), eq(schema.lessons.userId, userId)));
  const standardName = defaultWorksheetName(lesson.title, kind, variant);
  const name = customWorksheetName(b.name);
  const filename = `${name || standardName}.${format}`;
  const unsolved = worksheet.sections.flatMap((s) => s.questions).filter((q) => !q.answer || (variant === "solutions" && !q.steps.length)).length;
  return { ...(await ensureExport(userId, lessonId, { worksheet, variant, format }, variant, format, filename, name && name !== standardName ? name : undefined)), unsolved };
}

/** POST /api/brands/preview: the sample worksheet in an unsaved branding (brand editor's "Sample PDF"). */
export async function createBrandPreview(userId: string, body: unknown) {
  const brand = parseBrand({ ...(body as object), name: (body as { name?: string })?.name?.trim() || "Preview" });
  return ensureExport(userId, null, { sample: true, brand: { ...brand, updated_at: "" }, variant: "worksheet", format: "pdf" }, "worksheet", "pdf", "Sample worksheet.pdf");
}

export async function getExport(userId: string, id: string) {
  if (!UUID.test(id)) throw new LessonError("This file doesn't exist.", 404);
  const t = schema.worksheetExports;
  const [row] = await db().select().from(t).where(and(eq(t.id, id), eq(t.userId, userId))).limit(1);
  if (!row) throw new LessonError("This file doesn't exist.", 404);
  let status = row.status;
  let error = row.error;
  if ((status === "queued" || status === "rendering") && Date.now() - row.updatedAt.getTime() > STALE_MS) {
    status = "failed";
    error = "This took too long. Try again.";
  }
  return { id: row.id, status, error, filename: row.filename, format: row.format, variant: row.variant, key: row.key };
}

/** Delete-all-data: every branding and file record (the files go with the user's storage prefix). */
export async function deleteAllBranding(userId: string) {
  await db().delete(schema.worksheetExports).where(eq(schema.worksheetExports.userId, userId));
  await db().update(schema.lessons).set({ brandId: null }).where(eq(schema.lessons.userId, userId));
  await db().delete(schema.brands).where(eq(schema.brands.userId, userId));
}

