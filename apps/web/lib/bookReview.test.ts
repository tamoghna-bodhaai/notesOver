import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSection, matchesSection, paragraphs } from "./bookReview";

const section = { heading: "Example 16", id: "example", fileId: "chapter", pageStart: 21, pageEnd: 22, kind: "example" as const, summary: "Associativity" };

test("prose breaks and solution headings leave matrix rows and TeX commands intact", () => {
  const matrix = "$A=\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}$";
  const text = "Given " + matrix + "\\n\\nSolution: $a\\ne b$";
  assert.deepEqual(paragraphs(text, "example"), ["Given", matrix, "Solution", "$a\\ne b$"]);
  assert.deepEqual(checkSection(section, text), ["Possible formatting error"]);
  assert.deepEqual(checkSection(section, matrix), []);
});

test("book search covers headings, summaries, body and inclusive page ranges", () => {
  for (const query of ["example 16", "ASSOCIATIVITY", "product", "p. 21", "page 22"])
    assert.ok(matchesSection(section, "Matrix product", query));
  assert.ok(!matchesSection(section, "Matrix product", "page 23"));
});

test("checks distinguish missing figures and incomplete formulas", () => {
  assert.equal(checkSection(section, "[Figure: Portrait]").length, 1);
  assert.deepEqual(checkSection({ ...section, figureCount: 1 }, "[Figure: Portrait]"), []);
  assert.equal(checkSection(section, "$x").length, 1);
  assert.equal(checkSection(section, "").length, 1);
});
