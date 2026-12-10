import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProblemReview } from "./ProblemReview";
import { formatProblemStatement, normalizeProblemText } from "../lib/problem-text";

test("the review shows extracted answer choices after the question's line breaks", () => {
  const extracted = String.raw`Find the ratio $r_1 : r_2$.\n\n(A) $9 : 4$ (B) $2 : 3$`;
  const text = normalizeProblemText(extracted);
  const html = renderToStaticMarkup(
    <ProblemReview problem={{ id: "question", materialId: "image", tags: [], text }}>
      <button>Explain this</button>
    </ProblemReview>,
  );

  assert.match(html, /whitespace-pre-line/);
  assert.match(html, /\.\n\n\(A\)/);
  assert.match(html, /class="katex"/);
  assert.doesNotMatch(html, /\\n/);
});

test("normalization preserves LaTeX commands and literal escapes in code spans", () => {
  const math = String.raw`$\nu \neq 0$ and $$\nu > 0$$`;
  const code = "`\\n`";
  assert.equal(normalizeProblemText(`${math}\\n(A) Read ${code}`), `${math}\n(A) Read ${code}`);
});

test("legacy inline choices become a list without splitting math", () => {
  assert.equal(
    formatProblemStatement("Find the ratio $f(A):f(B)$. (A) $9:4$ (B) $2:3$ (C) $3:2$"),
    "Find the ratio $f(A):f(B)$.\n\n(A) $9:4$\n(B) $2:3$\n(C) $3:2$",
  );
});
