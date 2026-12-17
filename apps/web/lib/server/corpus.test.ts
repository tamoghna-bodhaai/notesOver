/** The access tests need a migrated Postgres: npx tsx --env-file=../../.env --test lib/server/corpus.test.ts. They're skipped without one. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { materialTopics, corpusStyleSchema, EMPTY_STYLE, mergeStyle } from "../corpus";
import { cleanSections, joinContinued, textPages } from "./corpusReader";
import { getCorpus, reviewText, reviewSource, lessonCorpus, listCorpora, parseSource, sourceKey, updateCorpus } from "./corpus";
import { db, schema } from "./db";
import { cacheKey, type LessonSettings } from "./lessons";
import { buildExcerpts, sourceBlock } from "./sourcePrompt";

const skip = !process.env.DATABASE_URL;
const people: string[] = [], orgs: string[] = [];
after(async () => {
  if (skip) return;
  await db().delete(schema.users).where(inArray(schema.users.id, people));
  await db().delete(schema.organizations).where(inArray(schema.organizations.id, orgs));
  process.exit(process.exitCode ?? 0); // the pool keeps the process open
});

const lesson = { board: "cbse", chapterRef: "r" };
const settings: LessonSettings = { length: "medium", style: "intuitive", narrator: "hinglish-f" };

test("AI-generated cache keys are the ones finished videos were saved under", () => {
  assert.equal(cacheKey("u", lesson, settings, { kind: "topic", text: 'Explain "A"' }), "dd70068786d551edc36d3bcc37781c6611da22ba8d158d1aa6963cf31e839d92");
  assert.equal(cacheKey("u", lesson, settings, { kind: "problem", text: "Q", answer: "2" }), "d60a9cf5221c6218af9d9502a363785cb9c2992f561b1d18d4714fa730ea5f97");
});

test("a material, its revision and the mode each make a different video", () => {
  const key = (revision: number, mode: "close" | "guide", style: LessonSettings["style"] = "intuitive") =>
    cacheKey("u", lesson, { ...settings, style }, { kind: "topic", text: "A" }, sourceKey({ id: "c", revision }, mode));
  assert.equal(new Set([key(1, "close"), key(2, "close"), key(1, "guide"), cacheKey("u", lesson, settings, { kind: "topic", text: "A" })]).size, 4);
  assert.equal(key(1, "close"), key(1, "close", "rigorous"), "the material decides the style, so the old choice doesn't matter");
});

test("turning examples on makes a different explainer, but not a different worked example", () => {
  const item = { kind: "topic", text: "A" } as const;
  assert.notEqual(cacheKey("u", lesson, { ...settings, examples: true }, item), cacheKey("u", lesson, settings, item));
  assert.equal(cacheKey("u", lesson, { ...settings, examples: false }, item), cacheKey("u", lesson, settings, item), "off keeps the keys of videos made before the option existed");
  const worked = { kind: "problem", text: "Q", exampleFor: "x" } as const;
  assert.equal(cacheKey("u", lesson, { ...settings, examples: true }, worked), cacheKey("u", lesson, settings, worked));
});

const section = (text: string, continues = false, page = 1) => ({ heading: `H${page}`, kind: "concept" as const, continues, pageStart: page, pageEnd: page, summary: "", text });

test("sections that run across page groups are joined", () => {
  const out = joinContinued([section("a", true, 1), section("b", false, 5), section("c", true, 6), section("d", true, 11), section("e", false, 12)]);
  assert.deepEqual(out.map((s) => [s.text, s.pageStart, s.pageEnd]), [["a", 1, 1], ["b\nc\nd", 5, 11], ["e", 12, 12]]);
});

test("model sections are kept within their pages, and only the first can continue", () => {
  const out = cleanSections([{ heading: "", kind: "poem", text: " x ", pageStart: 99, continues: true }, { text: "y", continues: true }, { text: " " }, null], [6, 7]);
  assert.deepEqual(out.map((s) => [s.heading, s.kind, s.continues, s.pageStart, s.pageEnd]), [["Untitled section", "concept", true, 7, 7], ["Untitled section", "concept", false, 6, 7]]);
});

test("text is split without losing any", () => {
  const text = Array.from({ length: 50 }, (_, i) => `Line ${i} of the notes.`).join("\n");
  const pages = textPages(text, 200);
  assert.ok(pages.every((p) => p.length <= 200));
  assert.equal(pages.join("\n"), text);
});

test("excerpts keep short sections whole, stay under the cap and in order", () => {
  const out = buildExcerpts([section("long ".repeat(400), false, 1), section("short", false, 2)], 500);
  assert.match(out, /^### H1[\s\S]+\[…\]\n\n### H2 \(concept, p\. 2\)\nshort$/);
  assert.ok(out.length < 600);
});

test("a solved example is kept whole when longer explanations have to be cut", () => {
  const example = { ...section("step ".repeat(60) + "ANSWER", false, 2), kind: "example" as const };
  const out = buildExcerpts([section("long ".repeat(400), false, 1), example, section("more ".repeat(20), false, 3)], 500);
  assert.ok(out.includes(example.text));
  assert.match(out, /^### H1[\s\S]+\[…\]\n\n### H2/);
});

test("only Follow closely reuses the material's own definitions and examples", () => {
  const base = { name: "Book", covered: true, style: EMPTY_STYLE, excerpts: "x" };
  const close = sourceBlock({ ...base, mode: "close" }), guide = sourceBlock({ ...base, mode: "guide" });
  assert.match(close, /word for word/);
  assert.doesNotMatch(close, /don't copy its sentences/);
  assert.match(guide, /don't copy its sentences/);
  assert.doesNotMatch(guide, /word for word/);
});

test("a new reading replaces only the style the teacher left alone", () => {
  const before = { ...EMPTY_STYLE, tone: "old tone", order: "old order" };
  const merged = mergeStyle({ ...before, tone: "mine", notes: "Use SI units" }, before, { ...EMPTY_STYLE, tone: "new tone", order: "new order" });
  assert.deepEqual([merged.tone, merged.order, merged.notes], ["mine", "new order", "Use SI units"]);
});

test("saved textbook styles recover legacy math delimiters without changing the formulas", () => {
  const escape = "\x1b";
  const legacy = `Use ${escape}(a,b)${escape}, ${escape}A\\times B${escape} and ${escape}\\mathbb{R}${escape}.`;
  const notation = String.raw`Use $(a,b)$, $A\times B$ and $\mathbb{R}$.`;
  const notes = String.raw`Write $f:X\to Y$ on its own line.`;
  const previous = corpusStyleSchema.parse({ notation: legacy });
  const current = corpusStyleSchema.parse({ notation: legacy, notes });
  assert.equal(current.notation, notation);
  assert.equal(current.notes, notes);
  assert.deepEqual(corpusStyleSchema.parse(current), current);
  const detected = { ...EMPTY_STYLE, notation: String.raw`Use $A\subseteq B$.` };
  assert.deepEqual(mergeStyle(current, previous, detected), { ...detected, notes });
});

test("a topic the material doesn't cover gets its style without pages", () => {
  const base = { name: "Book", mode: "close" as const, style: { ...EMPTY_STYLE, notation: "Use u and v" }, excerpts: "" };
  assert.match(sourceBlock({ ...base, covered: false }), /does not cover[\s\S]+Use u and v/);
  assert.doesNotMatch(sourceBlock({ ...base, covered: false }), /Pages that teach/);
});

async function person(role: "teacher" | "student", org?: string) {
  const [u] = await db().insert(schema.users).values({ name: role, email: `${randomUUID()}@test.local`, authProvider: "dev", role }).returning({ id: schema.users.id });
  people.push(u.id);
  if (org) await db().insert(schema.orgMembers).values({ orgId: org, userId: u.id, role });
  return u.id;
}

test("shared material: colleagues can use it, not change it; students and outsiders never see it", { skip }, async () => {
  const [org] = await db().insert(schema.organizations).values({ name: "Test School", kind: "school" }).returning({ id: schema.organizations.id });
  orgs.push(org.id);
  const [owner, colleague, student, outsider] = [await person("teacher", org.id), await person("teacher", org.id), await person("student", org.id), await person("teacher")];
  const [c] = await db().insert(schema.corpora).values({ userId: owner, name: "Book", style: EMPTY_STYLE, styleStatus: "ready" }).returning({ id: schema.corpora.id });
  await assert.rejects(parseSource(owner, { corpusId: c.id }), /no pages to write from/);
  await db().insert(schema.corpusFiles).values({ corpusId: c.id, name: "f", storageKey: "x", kind: "text", status: "ready", pages: 1 });
  const sees = async (id: string) => (await listCorpora(id)).some((x) => x.id === c.id);

  assert.deepEqual([await sees(owner), await sees(colleague)], [true, false], "private until shared");
  await updateCorpus(owner, c.id, { shared: true });
  assert.deepEqual([await sees(colleague), await sees(student), await sees(outsider)], [true, false, false]);
  assert.deepEqual(await reviewText(colleague, c.id), { viewer: colleague, texts: {} });
  await assert.rejects(reviewText(student, c.id), /no longer shared/);
  await assert.rejects(reviewSource(colleague, c.id, randomUUID()), /Only the teacher who added/);
  await assert.rejects(reviewSource(owner, c.id, randomUUID()), /Source file unavailable/);
  const source = await parseSource(colleague, { corpusId: c.id, mode: "guide" });
  assert.deepEqual(source, { corpusId: c.id, name: "Book", mode: "guide" });
  await assert.rejects(updateCorpus(colleague, c.id, { name: "Mine now" }), /Only the teacher who added/);
  await assert.rejects(getCorpus(student, c.id), /no longer shared/);
  await assert.rejects(updateCorpus(outsider, c.id, { name: "x" }), /no longer shared/);

  await updateCorpus(owner, c.id, { style: { ...EMPTY_STYLE, tone: "warm" } });
  assert.equal((await db().select().from(schema.corpora).where(eq(schema.corpora.id, c.id)))[0].revision, 1, "an edited style makes new videos");
  await updateCorpus(owner, c.id, { shared: false });
  await assert.rejects(lessonCorpus(colleague, source!), /Pick another script source/);

  await updateCorpus(owner, c.id, { shared: true });
  await db().delete(schema.orgMembers).where(eq(schema.orgMembers.userId, owner));
  assert.equal(await sees(colleague), false, "an owner who leaves the school takes their material with them");
});

test("material topics retain duplicate headings and keep related sections within each file", () => {
  const topic = { ...section("text"), fileId: "A", id: "1" };
  const result = materialTopics([topic, { ...topic, id: "2", kind: "example" },
    { ...topic, id: "3" }, { ...topic, id: "4", fileId: "B", kind: "activity" }]);
  assert.deepEqual(result.map(t => t.ids), [["1", "2"], ["3"], ["4"]]);
});

test("figure regions are validated and preserved across continued sections", () => {
  const figure = { page: 2, caption: "Diagram", box: [10, 20, 500, 700] };
  const cleaned = cleanSections([{ ...section("b", true, 2), figures: [
    figure, { ...figure, page: 3 }, { ...figure, box: [300, 0, 200, 800] },
    { ...figure, box: [0, 0, 1200, 600] }, null,
  ] }], [2]);
  const merged = joinContinued([{ ...section("a"), figures: [] }, ...cleaned]);
  assert.deepEqual(merged[0].figures, [{ ...figure, jpeg: "" }]);
});
